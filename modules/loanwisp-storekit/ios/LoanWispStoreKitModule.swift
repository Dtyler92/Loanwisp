import ExpoModulesCore
import StoreKit

/// StoreKit 2 bridge for LoanWisp's annual auto-renewable Pro subscription.
/// Access is derived only from verified, unrevoked, unexpired transactions.
public final class LoanWispStoreKitModule: Module {
  private let proProductId = "com.dtyler.loanwisp.pro.annual"
  private let cacheKey = "loanwisp.pro.verifiedExpiration"
  private var updatesTask: Task<Void, Never>?
  private var expirationTasks: [String: Task<Void, Never>] = [:]

  public func definition() -> ModuleDefinition {
    Name("LoanWispStoreKit")
    Events("onEntitlementChanged")

    OnCreate {
      self.updatesTask = self.observeTransactions()
    }
    OnDestroy {
      self.updatesTask?.cancel()
      self.expirationTasks.values.forEach { $0.cancel() }
      self.expirationTasks.removeAll()
    }

    AsyncFunction("getEntitlement") { (productId: String) async -> [String: Any?] in
      guard productId == self.proProductId else {
        return self.payload(false, "error", nil, productId, "Unexpected product identifier", nil)
      }
      let loadedProduct = try? await self.product(productId)
      if let loadedProduct, !self.isAnnualSubscription(loadedProduct) {
        self.clearCachedExpiration(productId)
        return self.payload(false, "wrongProductType", loadedProduct.displayPrice, productId, "Expected an auto-renewable subscription", nil)
      }
      return await self.currentEntitlement(
        productId: productId,
        displayPrice: loadedProduct?.displayPrice
      )
    }

    AsyncFunction("purchase") { (productId: String) async throws -> [String: Any?] in
      guard productId == self.proProductId else {
        return self.payload(false, "error", nil, productId, "Unexpected product identifier", nil)
      }
      guard let product = try await self.product(productId) else {
        return self.payload(false, "error", nil, productId, "Product unavailable", nil)
      }
      guard self.isAnnualSubscription(product) else {
        self.clearCachedExpiration(productId)
        return self.payload(false, "wrongProductType", product.displayPrice, productId, "Expected a one-year auto-renewable subscription", nil)
      }

      switch try await product.purchase() {
      case .success(let verification):
        switch verification {
        case .verified(let transaction):
          let result = self.evaluate(
            transaction,
            productId: productId,
            displayPrice: product.displayPrice,
            now: Date(),
            cacheIfActive: true
          )
          await transaction.finish()
          return result
        case .unverified(_, let error):
          self.clearCachedExpiration(productId)
          return self.payload(false, "error", product.displayPrice, productId, error.localizedDescription, nil)
        }
      case .pending:
        return self.payload(false, "pending", product.displayPrice, productId, nil, nil)
      case .userCancelled:
        return self.payload(false, "cancelled", product.displayPrice, productId, nil, nil)
      @unknown default:
        return self.payload(false, "error", product.displayPrice, productId, "Unknown purchase state", nil)
      }
    }

    AsyncFunction("restore") { (productId: String) async throws -> [String: Any?] in
      guard productId == self.proProductId else {
        return self.payload(false, "error", nil, productId, "Unexpected product identifier", nil)
      }
      try await AppStore.sync()
      let loadedProduct = try? await self.product(productId)
      if let loadedProduct, !self.isAnnualSubscription(loadedProduct) {
        self.clearCachedExpiration(productId)
        return self.payload(false, "wrongProductType", loadedProduct.displayPrice, productId, "Expected an auto-renewable subscription", nil)
      }
      return await self.currentEntitlement(
        productId: productId,
        displayPrice: loadedProduct?.displayPrice
      )
    }
  }

  private func product(_ id: String) async throws -> Product? {
    try await Product.products(for: [id]).first
  }

  private func isAnnualSubscription(_ product: Product) -> Bool {
    product.type == .autoRenewable &&
      product.subscription?.subscriptionPeriod.unit == .year &&
      product.subscription?.subscriptionPeriod.value == 1
  }

  private func currentEntitlement(productId: String, displayPrice: String?) async -> [String: Any?] {
    let now = Date()

    for await result in Transaction.currentEntitlements {
      switch result {
      case .verified(let transaction) where transaction.productID == productId:
        return evaluate(
          transaction,
          productId: productId,
          displayPrice: displayPrice,
          now: now,
          cacheIfActive: true
        )
      case .unverified(let transaction, let error) where transaction.productID == productId:
        clearCachedExpiration(productId)
        return payload(false, "error", displayPrice, productId, error.localizedDescription, nil)
      default:
        continue
      }
    }

    // latest(for:) is used only to invalidate revoked, refunded, mistyped, or expired
    // subscriptions. Its historical transaction never reactivates access.
    if let latest = await Transaction.latest(for: productId) {
      switch latest {
      case .verified(let transaction):
        if transaction.productType != .autoRenewable ||
            transaction.revocationDate != nil ||
            transaction.expirationDate == nil ||
            transaction.expirationDate! <= now {
          return evaluate(
            transaction,
            productId: productId,
            displayPrice: displayPrice,
            now: now,
            cacheIfActive: false
          )
        }
      case .unverified(_, let error):
        clearCachedExpiration(productId)
        return payload(false, "error", displayPrice, productId, error.localizedDescription, nil)
      }
    }

    // StoreKit normally supplies signed current entitlements offline. This final
    // fallback grants access only until the last verified expiration timestamp.
    if let expirationDate = cachedExpirationDate(productId), expirationDate > now {
      scheduleExpiration(productId, expirationDate)
      return payload(true, "verified", displayPrice, productId, "Offline cached entitlement", expirationDate)
    }

    clearCachedExpiration(productId)
    return payload(false, "idle", displayPrice, productId, nil, nil)
  }

  private func evaluate(
    _ transaction: Transaction,
    productId: String,
    displayPrice: String?,
    now: Date,
    cacheIfActive: Bool
  ) -> [String: Any?] {
    guard transaction.productID == productId else {
      clearCachedExpiration(productId)
      return payload(false, "error", displayPrice, productId, "Unexpected product identifier", nil)
    }
    guard transaction.productType == .autoRenewable else {
      clearCachedExpiration(productId)
      return payload(false, "wrongProductType", displayPrice, productId, "Expected an auto-renewable subscription", nil)
    }
    if transaction.revocationDate != nil {
      clearCachedExpiration(productId)
      return payload(false, "revoked", displayPrice, productId, nil, transaction.expirationDate)
    }
    guard let expirationDate = transaction.expirationDate else {
      clearCachedExpiration(productId)
      return payload(false, "error", displayPrice, productId, "Subscription has no expiration date", nil)
    }
    guard expirationDate > now else {
      clearCachedExpiration(productId)
      return payload(false, "expired", displayPrice, productId, nil, expirationDate)
    }
    guard cacheIfActive else {
      return payload(false, "idle", displayPrice, productId, nil, expirationDate)
    }

    cacheVerifiedExpiration(expirationDate, productId)
    return payload(true, "verified", displayPrice, productId, nil, expirationDate)
  }

  private func observeTransactions() -> Task<Void, Never> {
    Task(priority: .background) { [weak self] in
      for await result in Transaction.updates {
        guard let self else { return }
        switch result {
        case .verified(let transaction):
          guard transaction.productID == self.proProductId else { continue }
          let update = self.evaluate(
            transaction,
            productId: transaction.productID,
            displayPrice: nil,
            now: Date(),
            cacheIfActive: true
          )
          self.sendEvent("onEntitlementChanged", update)
          await transaction.finish()
        case .unverified(let transaction, let error):
          guard transaction.productID == self.proProductId else { continue }
          self.clearCachedExpiration(transaction.productID)
          self.sendEvent(
            "onEntitlementChanged",
            self.payload(false, "error", nil, transaction.productID, error.localizedDescription, nil)
          )
        }
      }
    }
  }

  private func cachedExpirationDate(_ productId: String) -> Date? {
    let timestamp = UserDefaults.standard.double(forKey: "\(cacheKey).\(productId)")
    return timestamp > 0 ? Date(timeIntervalSince1970: timestamp) : nil
  }

  private func cacheVerifiedExpiration(_ expirationDate: Date, _ productId: String) {
    UserDefaults.standard.set(
      expirationDate.timeIntervalSince1970,
      forKey: "\(cacheKey).\(productId)"
    )
    scheduleExpiration(productId, expirationDate)
  }

  private func clearCachedExpiration(_ productId: String) {
    UserDefaults.standard.removeObject(forKey: "\(cacheKey).\(productId)")
    expirationTasks[productId]?.cancel()
    expirationTasks[productId] = nil
  }

  private func scheduleExpiration(_ productId: String, _ expirationDate: Date) {
    expirationTasks[productId]?.cancel()
    let delay = max(0, expirationDate.timeIntervalSinceNow)
    expirationTasks[productId] = Task { [weak self] in
      try? await Task.sleep(nanoseconds: UInt64(delay * 1_000_000_000))
      guard !Task.isCancelled, let self else { return }
      self.clearCachedExpiration(productId)
      self.sendEvent(
        "onEntitlementChanged",
        self.payload(false, "expired", nil, productId, nil, expirationDate)
      )
    }
  }

  private func payload(
    _ isPro: Bool,
    _ state: String,
    _ price: String?,
    _ productId: String,
    _ message: String?,
    _ expirationDate: Date?
  ) -> [String: Any?] {
    [
      "isPro": isPro,
      "state": state,
      "displayPrice": price,
      "productId": productId,
      "message": message,
      "productType": state == "wrongProductType" ? nil : "autoRenewable",
      "expirationDate": expirationDate.map { ISO8601DateFormatter().string(from: $0) },
      "expirationTimestampMs": expirationDate.map { $0.timeIntervalSince1970 * 1_000 }
    ]
  }
}

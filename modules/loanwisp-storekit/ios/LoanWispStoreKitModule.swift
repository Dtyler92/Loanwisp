import ExpoModulesCore
import StoreKit

/// StoreKit 2 bridge for LoanWisp's annual auto-renewable Pro subscription.
/// All mutable StoreKit/cache state is isolated to the main actor. Expiration
/// boundaries are re-queried by JavaScript; native timers never grant or revoke.
@MainActor
public final class LoanWispStoreKitModule: Module {
  private struct CachedEntitlement: Codable {
    let effectiveExpiration: Date
    let signedDate: Date
    let transactionId: String
    let state: String
  }

  nonisolated private let proProductId = "com.dtyler.loanwisp.pro.annual"
  nonisolated private let cacheKey = "loanwisp.pro.verifiedEffectiveExpiration"
  nonisolated private let sourceSessionId = UUID().uuidString
  private var updatesTask: Task<Void, Never>?
  private var revision = 0

  nonisolated public func definition() -> ModuleDefinition {
    Name("LoanWispStoreKit")
    Events("onEntitlementChanged")

    OnCreate {
      Task { @MainActor [weak self] in
        guard let self else { return }
        self.updatesTask = self.observeTransactions()
      }
    }
    OnDestroy {
      Task { @MainActor [weak self] in
        self?.updatesTask?.cancel()
        self?.updatesTask = nil
      }
    }

    AsyncFunction("getEntitlement") { (productId: String) async -> [String: Any?] in
      await self.refresh(productId: productId).payload
    }

    AsyncFunction("purchase") { (productId: String) async throws -> [String: Any?] in
      guard productId == self.proProductId else {
        return self.payload(false, "error", nil, productId, "Unexpected product identifier", nil, nil, nil, await self.nextRevision())
      }
      guard let product = try await self.product(productId) else {
        return self.payload(false, "error", nil, productId, "Product unavailable", nil, nil, nil, await self.nextRevision())
      }
      guard self.isAnnualSubscription(product) else {
        await self.clearCachedEntitlement()
        return self.payload(false, "wrongProductType", product.displayPrice, productId, "Expected a one-year auto-renewable subscription", nil, nil, nil, await self.nextRevision())
      }

      switch try await product.purchase() {
      case .success(let verification):
        switch verification {
        case .verified(let transaction):
          await transaction.finish()
          return await self.refresh(productId: productId, loadedProduct: product).payload
        case .unverified(let transaction, let error):
          return self.payload(false, "unverified", product.displayPrice, productId, error.localizedDescription, transaction.expirationDate, transaction.signedDate, String(transaction.id), await self.nextRevision())
        }
      case .pending:
        return self.payload(false, "pending", product.displayPrice, productId, nil, nil, nil, nil, await self.nextRevision())
      case .userCancelled:
        return self.payload(false, "cancelled", product.displayPrice, productId, nil, nil, nil, nil, await self.nextRevision())
      @unknown default:
        return self.payload(false, "error", product.displayPrice, productId, "Unknown purchase state", nil, nil, nil, await self.nextRevision())
      }
    }

    AsyncFunction("restore") { (productId: String) async throws -> [String: Any?] in
      guard productId == self.proProductId else {
        return self.payload(false, "error", nil, productId, "Unexpected product identifier", nil, nil, nil, await self.nextRevision())
      }
      try await AppStore.sync()
      return await self.refresh(productId: productId).payload
    }
  }

  private func nextRevision() -> Int {
    revision += 1
    return revision
  }

  nonisolated private func product(_ id: String) async throws -> Product? {
    try await Product.products(for: [id]).first
  }

  nonisolated private func isAnnualSubscription(_ product: Product) -> Bool {
    product.type == .autoRenewable &&
      product.subscription?.subscriptionPeriod.unit == .year &&
      product.subscription?.subscriptionPeriod.value == 1
  }

  private func refresh(
    productId: String,
    loadedProduct: Product? = nil
  ) async -> (payload: [String: Any?], isCurrent: Bool) {
    let queryRevision = nextRevision()
    guard productId == proProductId else {
      return (payload(false, "error", nil, productId, "Unexpected product identifier", nil, nil, nil, queryRevision), true)
    }

    let product = loadedProduct ?? (try? await self.product(productId))
    if let product, !isAnnualSubscription(product) {
      if queryRevision == revision { clearCachedEntitlement() }
      return (payload(false, "wrongProductType", product.displayPrice, productId, "Expected a one-year auto-renewable subscription", nil, nil, nil, queryRevision), queryRevision == revision)
    }

    let result = await currentEntitlement(
      productId: productId,
      product: product,
      displayPrice: product?.displayPrice,
      queryRevision: queryRevision
    )
    return (result, queryRevision == revision)
  }

  private func currentEntitlement(
    productId: String,
    product: Product?,
    displayPrice: String?,
    queryRevision: Int
  ) async -> [String: Any?] {
    let now = Date()

    if let subscription = product?.subscription,
       let statuses = try? await subscription.status {
      let matching = statuses.filter { status in
        switch status.transaction {
        case .verified(let transaction): return transaction.productID == productId
        case .unverified(let transaction, _): return transaction.productID == productId
        }
      }
      if !matching.isEmpty {
        let candidates = matching.map {
          evaluateStatus($0, productId: productId, displayPrice: displayPrice, now: now, revision: queryRevision)
        }
        let selected = candidates.reduce(candidates[0], preferNewerPayload)
        applyCacheIfCurrent(selected, queryRevision: queryRevision)
        return selected
      }
    }

    // Signed current entitlements remain useful offline when subscription status
    // cannot be loaded. They can grant only through the verified transaction expiry.
    for await result in Transaction.currentEntitlements {
      switch result {
      case .verified(let transaction) where transaction.productID == productId:
        let evaluated = evaluateTransaction(transaction, displayPrice: displayPrice, now: now, revision: queryRevision)
        applyCacheIfCurrent(evaluated, queryRevision: queryRevision)
        return evaluated
      case .unverified(let transaction, let error) where transaction.productID == productId:
        let denied = payload(false, "unverified", displayPrice, productId, error.localizedDescription, transaction.expirationDate, transaction.signedDate, String(transaction.id), queryRevision)
        applyCacheIfCurrent(denied, queryRevision: queryRevision)
        return denied
      default:
        continue
      }
    }

    // A historical latest transaction can only deny; it never reactivates access.
    if let latest = await Transaction.latest(for: productId) {
      switch latest {
      case .verified(let transaction):
        if transaction.productType != .autoRenewable || transaction.revocationDate != nil || transaction.expirationDate == nil || transaction.expirationDate! <= now {
          let denied = evaluateTransaction(transaction, displayPrice: displayPrice, now: now, revision: queryRevision)
          applyCacheIfCurrent(denied, queryRevision: queryRevision)
          return denied
        }
      case .unverified(let transaction, let error):
        let denied = payload(false, "unverified", displayPrice, productId, error.localizedDescription, transaction.expirationDate, transaction.signedDate, String(transaction.id), queryRevision)
        applyCacheIfCurrent(denied, queryRevision: queryRevision)
        return denied
      }
    }

    // Offline fallback is bounded by the last verified transaction expiry or
    // verified grace-period boundary and carries its original ordering metadata.
    if let cached = cachedEntitlement(), cached.effectiveExpiration > now {
      return payload(true, cached.state, displayPrice, productId, "Offline cached entitlement", cached.effectiveExpiration, cached.signedDate, cached.transactionId, queryRevision)
    }

    if queryRevision == revision { clearCachedEntitlement() }
    return payload(false, "idle", displayPrice, productId, nil, nil, nil, nil, queryRevision)
  }

  private func evaluateStatus(
    _ status: Product.SubscriptionInfo.Status,
    productId: String,
    displayPrice: String?,
    now: Date,
    revision: Int
  ) -> [String: Any?] {
    guard case .verified(let transaction) = status.transaction else {
      let transaction = status.transaction.unsafePayloadValue
      return payload(false, "unverified", displayPrice, productId, "Subscription transaction could not be verified", transaction.expirationDate, transaction.signedDate, String(transaction.id), revision)
    }
    guard case .verified(let renewalInfo) = status.renewalInfo else {
      return payload(false, "unverified", displayPrice, productId, "Subscription renewal status could not be verified", transaction.expirationDate, transaction.signedDate, String(transaction.id), revision)
    }
    guard transaction.productID == productId else {
      return payload(false, "error", displayPrice, productId, "Unexpected product identifier", nil, transaction.signedDate, String(transaction.id), revision)
    }
    guard transaction.productType == .autoRenewable else {
      return payload(false, "wrongProductType", displayPrice, productId, "Expected an auto-renewable subscription", nil, transaction.signedDate, String(transaction.id), revision)
    }
    if transaction.revocationDate != nil {
      return payload(false, "revoked", displayPrice, productId, nil, transaction.expirationDate, transaction.signedDate, String(transaction.id), revision)
    }

    switch status.state {
    case .subscribed:
      guard let expiration = transaction.expirationDate, expiration > now else {
        return payload(false, "expired", displayPrice, productId, nil, transaction.expirationDate, transaction.signedDate, String(transaction.id), revision)
      }
      return payload(true, "verified", displayPrice, productId, nil, expiration, transaction.signedDate, String(transaction.id), revision)
    case .inGracePeriod:
      guard let graceBoundary = renewalInfo.gracePeriodExpirationDate, graceBoundary > now else {
        return payload(false, "expired", displayPrice, productId, "Billing grace period has ended", renewalInfo.gracePeriodExpirationDate, transaction.signedDate, String(transaction.id), revision)
      }
      return payload(true, "inGracePeriod", displayPrice, productId, nil, graceBoundary, transaction.signedDate, String(transaction.id), revision)
    case .inBillingRetryPeriod:
      return payload(false, "billingRetry", displayPrice, productId, "Billing retry has no verified active grace period", transaction.expirationDate, transaction.signedDate, String(transaction.id), revision)
    case .expired:
      return payload(false, "expired", displayPrice, productId, nil, transaction.expirationDate, transaction.signedDate, String(transaction.id), revision)
    case .revoked:
      return payload(false, "revoked", displayPrice, productId, nil, transaction.expirationDate, transaction.signedDate, String(transaction.id), revision)
    @unknown default:
      return payload(false, "error", displayPrice, productId, "Unknown subscription state", transaction.expirationDate, transaction.signedDate, String(transaction.id), revision)
    }
  }

  private func evaluateTransaction(
    _ transaction: Transaction,
    displayPrice: String?,
    now: Date,
    revision: Int
  ) -> [String: Any?] {
    let id = String(transaction.id)
    guard transaction.productID == proProductId else {
      return payload(false, "error", displayPrice, proProductId, "Unexpected product identifier", nil, transaction.signedDate, id, revision)
    }
    guard transaction.productType == .autoRenewable else {
      return payload(false, "wrongProductType", displayPrice, proProductId, "Expected an auto-renewable subscription", nil, transaction.signedDate, id, revision)
    }
    if transaction.revocationDate != nil {
      return payload(false, "revoked", displayPrice, proProductId, nil, transaction.expirationDate, transaction.signedDate, id, revision)
    }
    guard let expiration = transaction.expirationDate else {
      return payload(false, "error", displayPrice, proProductId, "Subscription has no expiration date", nil, transaction.signedDate, id, revision)
    }
    guard expiration > now else {
      return payload(false, "expired", displayPrice, proProductId, nil, expiration, transaction.signedDate, id, revision)
    }
    return payload(true, "verified", displayPrice, proProductId, nil, expiration, transaction.signedDate, id, revision)
  }

  private func observeTransactions() -> Task<Void, Never> {
    Task { @MainActor [weak self] in
      guard let self else { return }
      for await result in Transaction.updates {
        let transaction = result.unsafePayloadValue
        guard transaction.productID == self.proProductId else { continue }
        if case .verified(let verified) = result { await verified.finish() }
        let refreshed = await self.refresh(productId: self.proProductId)
        guard refreshed.isCurrent else { continue }
        self.sendEvent("onEntitlementChanged", refreshed.payload)
      }
    }
  }

  private func applyCacheIfCurrent(_ value: [String: Any?], queryRevision: Int) {
    guard queryRevision == revision else { return }
    let isPro = value["isPro"] as? Bool == true
    guard isPro,
          let boundaryMs = value["effectiveExpirationTimestampMs"] as? Double,
          let signedMs = value["signedDateTimestampMs"] as? Double,
          let transactionId = value["transactionId"] as? String,
          let state = value["state"] as? String else {
      clearCachedEntitlement()
      return
    }
    let record = CachedEntitlement(
      effectiveExpiration: Date(timeIntervalSince1970: boundaryMs / 1_000),
      signedDate: Date(timeIntervalSince1970: signedMs / 1_000),
      transactionId: transactionId,
      state: state
    )
    if let data = try? JSONEncoder().encode(record) {
      UserDefaults.standard.set(data, forKey: cacheKey)
    }
  }

  private func cachedEntitlement() -> CachedEntitlement? {
    guard let data = UserDefaults.standard.data(forKey: cacheKey) else { return nil }
    return try? JSONDecoder().decode(CachedEntitlement.self, from: data)
  }

  private func clearCachedEntitlement() {
    UserDefaults.standard.removeObject(forKey: cacheKey)
  }

  private func preferNewerPayload(_ left: [String: Any?], _ right: [String: Any?]) -> [String: Any?] {
    let leftSigned = left["signedDateTimestampMs"] as? Double ?? 0
    let rightSigned = right["signedDateTimestampMs"] as? Double ?? 0
    if leftSigned != rightSigned { return rightSigned > leftSigned ? right : left }
    let leftDenied = left["isPro"] as? Bool != true
    let rightDenied = right["isPro"] as? Bool != true
    if leftDenied != rightDenied { return rightDenied ? right : left }
    let leftBoundary = left["effectiveExpirationTimestampMs"] as? Double ?? 0
    let rightBoundary = right["effectiveExpirationTimestampMs"] as? Double ?? 0
    return rightBoundary >= leftBoundary ? right : left
  }

  nonisolated private func payload(
    _ isPro: Bool,
    _ state: String,
    _ price: String?,
    _ productId: String,
    _ message: String?,
    _ effectiveExpiration: Date?,
    _ signedDate: Date?,
    _ transactionId: String?,
    _ revision: Int
  ) -> [String: Any?] {
    [
      "isPro": isPro,
      "state": state,
      "displayPrice": price,
      "productId": productId,
      "message": message,
      "productType": state == "wrongProductType" ? nil : "autoRenewable",
      "expirationDate": effectiveExpiration.map { ISO8601DateFormatter().string(from: $0) },
      "expirationTimestampMs": effectiveExpiration.map { $0.timeIntervalSince1970 * 1_000 },
      "effectiveExpirationTimestampMs": effectiveExpiration.map { $0.timeIntervalSince1970 * 1_000 },
      "signedDateTimestampMs": signedDate.map { $0.timeIntervalSince1970 * 1_000 },
      "transactionId": transactionId,
      "sourceSessionId": sourceSessionId,
      "revision": revision
    ]
  }
}

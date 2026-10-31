import ExpoModulesCore
import StoreKit

/// StoreKit 2 source scaffold for the production iOS development build.
/// Entitlement is derived only from verified, unrevoked current transactions.
public final class LoanwellStoreKitModule: Module {
  private let cacheKey = "loanwell.pro.lastVerified"
  private var updatesTask: Task<Void, Never>?

  public func definition() -> ModuleDefinition {
    Name("LoanwellStoreKit")
    Events("onEntitlementChanged")

    OnCreate {
      self.updatesTask = self.observeTransactions()
    }
    OnDestroy { self.updatesTask?.cancel() }

    AsyncFunction("getEntitlement") { (productId: String) async -> [String: Any?] in
      let price = try? await self.product(productId)?.displayPrice
      return await self.currentEntitlement(productId: productId, displayPrice: price ?? nil)
    }

    AsyncFunction("purchase") { (productId: String) async throws -> [String: Any?] in
      guard let product = try await self.product(productId) else {
        return self.payload(false, "error", nil, productId, "Product unavailable")
      }
      switch try await product.purchase() {
      case .success(let verification):
        switch verification {
        case .verified(let transaction):
          guard transaction.revocationDate == nil else {
            return self.payload(false, "revoked", product.displayPrice, productId, nil)
          }
          await transaction.finish()
          self.cache(true, productId)
          return self.payload(true, "verified", product.displayPrice, productId, nil)
        case .unverified(_, let error):
          return self.payload(false, "error", product.displayPrice, productId, error.localizedDescription)
        }
      case .pending:
        return self.payload(false, "pending", product.displayPrice, productId, nil)
      case .userCancelled:
        return self.payload(false, "cancelled", product.displayPrice, productId, nil)
      @unknown default:
        return self.payload(false, "error", product.displayPrice, productId, "Unknown purchase state")
      }
    }

    AsyncFunction("restore") { (productId: String) async throws -> [String: Any?] in
      try await AppStore.sync()
      let price = try? await self.product(productId)?.displayPrice
      return await self.currentEntitlement(productId: productId, displayPrice: price ?? nil)
    }
  }

  private func product(_ id: String) async throws -> Product? {
    try await Product.products(for: [id]).first
  }

  private func currentEntitlement(productId: String, displayPrice: String?) async -> [String: Any?] {
    for await result in Transaction.currentEntitlements {
      guard case .verified(let transaction) = result, transaction.productID == productId else { continue }
      if transaction.revocationDate != nil {
        cache(false, productId)
        return payload(false, "revoked", displayPrice, productId, nil)
      }
      cache(true, productId)
      return payload(true, "verified", displayPrice, productId, nil)
    }
    // A refunded/revoked non-consumable may no longer appear in currentEntitlements,
    // so inspect its latest signed transaction before consulting the offline cache.
    if let latest = await Transaction.latest(for: productId) {
      switch latest {
      case .verified(let transaction):
        if transaction.revocationDate != nil {
          cache(false, productId)
          return payload(false, "revoked", displayPrice, productId, nil)
        }
        cache(true, productId)
        return payload(true, "verified", displayPrice, productId, nil)
      case .unverified(_, let error):
        return payload(false, "error", displayPrice, productId, error.localizedDescription)
      }
    }
    // StoreKit normally supplies cached signed transactions while offline. The local
    // marker is a final fallback for a temporarily unavailable StoreKit cache.
    let offline = UserDefaults.standard.bool(forKey: "\(cacheKey).\(productId)")
    return payload(offline, offline ? "verified" : "idle", displayPrice, productId, offline ? "Offline cached entitlement" : nil)
  }

  private func observeTransactions() -> Task<Void, Never> {
    Task(priority: .background) { [weak self] in
      for await result in Transaction.updates {
        guard let self else { return }
        switch result {
        case .verified(let transaction):
          let active = transaction.revocationDate == nil
          self.cache(active, transaction.productID)
          self.sendEvent("onEntitlementChanged", self.payload(active, active ? "verified" : "revoked", nil, transaction.productID, nil))
          await transaction.finish()
        case .unverified(let transaction, let error):
          self.sendEvent("onEntitlementChanged", self.payload(false, "error", nil, transaction.productID, error.localizedDescription))
        }
      }
    }
  }

  private func cache(_ active: Bool, _ productId: String) {
    UserDefaults.standard.set(active, forKey: "\(cacheKey).\(productId)")
  }

  private func payload(_ isPro: Bool, _ state: String, _ price: String?, _ productId: String, _ message: String?) -> [String: Any?] {
    ["isPro": isPro, "state": state, "displayPrice": price, "productId": productId, "message": message]
  }
}

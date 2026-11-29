/**
 * MashaHub Ghana - Minimal Vanilla JS Client
 * Handles dynamic bundle loading, smart Ghana prefix detection,
 * and seamless mobile checkout.
 */

document.addEventListener("DOMContentLoaded", () => {
  // State
  let currentNetwork = "mtn";
  let selectedBundle = null;
  let bundlesCache = {};

  // DOM Elements
  const networkTabs = document.querySelectorAll(".network-tab");
  const bundlesContainer = document.getElementById("bundles-container");
  const loadingIndicator = document.getElementById("bundles-loading");
  const phoneInput = document.getElementById("recipient-phone");
  const detectedNetworkBadge = document.getElementById("detected-network-badge");
  const selectedSummaryBar = document.getElementById("selected-summary-bar");
  const summaryVolume = document.getElementById("summary-volume");
  const summaryPrice = document.getElementById("summary-price");
  const checkoutBtn = document.getElementById("checkout-btn");
  const checkoutModal = document.getElementById("checkout-modal");
  const modalCloseBtn = document.getElementById("modal-close-btn");
  const modalSubmitBtn = document.getElementById("modal-submit-btn");
  const modalSpinner = document.getElementById("modal-spinner");
  const modalError = document.getElementById("modal-error");
  const paymentPhoneInput = document.getElementById("payment-phone");
  const sameAsRecipientCheckbox = document.getElementById("same-as-recipient");

  // Ghana Mobile Prefixes
  const PREFIX_MAP = {
    mtn: ["024", "025", "053", "054", "055", "059"],
    telecel: ["020", "050"],
    at: ["026", "027", "056", "057"],
  };

  /**
   * Detect Ghanaian network from phone prefix
   */
  function detectNetwork(phone) {
    const clean = phone.replace(/\D/g, "");
    if (clean.length < 3) return null;
    const prefix = clean.substring(0, 3);
    for (const [net, prefixes] of Object.entries(PREFIX_MAP)) {
      if (prefixes.includes(prefix)) {
        return net;
      }
    }
    return null;
  }

  /**
   * Fetch bundle list dynamically from the endpoint
   */
  async function loadBundles(networkCode) {
    currentNetwork = networkCode;
    selectedBundle = null;
    updateSummaryBar();

    // Update active tab styling
    networkTabs.forEach((tab) => {
      const tabNet = tab.getAttribute("data-network");
      if (tabNet === networkCode) {
        tab.classList.add("active");
      } else {
        tab.classList.remove("active");
      }
    });

    // Check cache or fetch
    if (bundlesCache[networkCode]) {
      renderBundles(bundlesCache[networkCode]);
      return;
    }

    loadingIndicator.classList.remove("hidden");
    bundlesContainer.innerHTML = "";

    try {
      const response = await fetch(`/api/bundles?network=${networkCode}`);
      const data = await response.json();

      if (data.success && data.bundles) {
        bundlesCache[networkCode] = data.bundles;
        renderBundles(data.bundles);
      } else {
        bundlesContainer.innerHTML = `
          <div class="col-span-2 text-center py-8 text-gray-500">
            Unable to load data bundles for this network right now.
          </div>
        `;
      }
    } catch (err) {
      bundlesContainer.innerHTML = `
        <div class="col-span-2 text-center py-8 text-red-500">
          Failed to connect to data service. Please check your internet connection.
        </div>
      `;
    } finally {
      loadingIndicator.classList.add("hidden");
    }
  }

  /**
   * Render bundle cards in responsive grid
   */
  function renderBundles(bundles) {
    if (!bundles || bundles.length === 0) {
      bundlesContainer.innerHTML = `
        <div class="col-span-2 text-center py-8 text-gray-500">
          No bundles found for this network.
        </div>
      `;
      return;
    }

    bundlesContainer.innerHTML = bundles
      .map((b) => {
        const isSelected = selectedBundle && selectedBundle.id === b.id;
        const popularTag = b.is_popular
          ? `<span class="bg-amber-100 text-amber-800 text-[10px] font-semibold px-2 py-0.5 rounded-full uppercase tracking-wider">Popular</span>`
          : "";

        return `
        <div class="bundle-card border rounded-2xl p-4 bg-white relative cursor-pointer shadow-sm hover:shadow-md ${
          isSelected ? "selected ring-2 ring-blue-600" : "border-gray-200"
        }" data-bundle-id="${b.id}">
          <div class="flex justify-between items-start mb-2">
            <div>
              <span class="text-xl font-extrabold text-gray-900 tracking-tight">${b.volume_label}</span>
              <p class="text-xs text-gray-500 font-medium">${b.validity}</p>
            </div>
            ${popularTag}
          </div>

          <div class="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between">
            <span class="text-base font-bold text-gray-900">${b.price_formatted}</span>
            <button type="button" class="text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors ${
              isSelected
                ? "bg-blue-600 text-white"
                : "bg-gray-100 text-gray-700 hover:bg-gray-200"
            }">
              ${isSelected ? "Selected" : "Select"}
            </button>
          </div>
        </div>
      `;
      })
      .join("");

    // Attach click events
    document.querySelectorAll(".bundle-card").forEach((card) => {
      card.addEventListener("click", () => {
        const bundleId = parseInt(card.getAttribute("data-bundle-id"), 10);
        const bundle = bundles.find((item) => item.id === bundleId);
        if (bundle) {
          selectedBundle = bundle;
          // Re-render to update selected border
          renderBundles(bundles);
          updateSummaryBar();
          
          // Auto-scroll slightly on mobile so user sees the checkout action
          if (window.innerWidth < 640) {
            selectedSummaryBar.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }
        }
      });
    });
  }

  /**
   * Update bottom sticky summary bar
   */
  function updateSummaryBar() {
    if (selectedBundle) {
      summaryVolume.textContent = `${currentNetwork.toUpperCase()} • ${selectedBundle.volume_label}`;
      summaryPrice.textContent = selectedBundle.price_formatted;
      selectedSummaryBar.classList.remove("translate-y-full", "opacity-0");
      selectedSummaryBar.classList.add("translate-y-0", "opacity-100");
    } else {
      selectedSummaryBar.classList.remove("translate-y-0", "opacity-100");
      selectedSummaryBar.classList.add("translate-y-full", "opacity-0");
    }
  }

  // Network Tab Click Event
  networkTabs.forEach((tab) => {
    tab.addEventListener("click", (e) => {
      e.preventDefault();
      const network = tab.getAttribute("data-network");
      loadBundles(network);
    });
  });

  // Phone input prefix detection
  phoneInput.addEventListener("input", (e) => {
    const rawVal = e.target.value.replace(/\D/g, "");
    const detected = detectNetwork(rawVal);

    if (detected) {
      const netNames = { mtn: "MTN", telecel: "Telecel", at: "AT" };
      detectedNetworkBadge.textContent = `${netNames[detected]} Detected`;
      detectedNetworkBadge.classList.remove("hidden");

      // Auto-switch network tab if different
      if (detected !== currentNetwork) {
        loadBundles(detected);
      }
    } else {
      detectedNetworkBadge.classList.add("hidden");
    }
  });

  // Same as recipient toggle
  sameAsRecipientCheckbox.addEventListener("change", (e) => {
    if (e.target.checked) {
      paymentPhoneInput.value = phoneInput.value;
      paymentPhoneInput.setAttribute("disabled", "true");
    } else {
      paymentPhoneInput.removeAttribute("disabled");
    }
  });

  // Open Checkout Modal
  checkoutBtn.addEventListener("click", () => {
    if (!selectedBundle) {
      alert("Please select a data bundle package first.");
      return;
    }

    const recipient = phoneInput.value.trim().replace(/\D/g, "");
    if (recipient.length !== 10) {
      phoneInput.focus();
      phoneInput.classList.add("ring-2", "ring-red-500");
      alert("Please enter a valid 10-digit Ghana phone number (e.g. 0244123456).");
      return;
    }
    phoneInput.classList.remove("ring-2", "ring-red-500");

    // Pre-fill payment phone
    if (sameAsRecipientCheckbox.checked) {
      paymentPhoneInput.value = recipient;
      paymentPhoneInput.setAttribute("disabled", "true");
    }

    // Update modal details
    document.getElementById("modal-bundle-name").textContent = selectedBundle.name;
    document.getElementById("modal-network-name").textContent = currentNetwork.toUpperCase();
    document.getElementById("modal-amount").textContent = selectedBundle.price_formatted;
    document.getElementById("modal-recipient").textContent = recipient;

    modalError.classList.add("hidden");
    checkoutModal.classList.remove("hidden");
  });

  // Close Checkout Modal
  modalCloseBtn.addEventListener("click", () => {
    checkoutModal.classList.add("hidden");
  });

  // Submit Order and Trigger Gateway MoMo
  modalSubmitBtn.addEventListener("click", async () => {
    const recipientPhone = phoneInput.value.trim().replace(/\D/g, "");
    const paymentPhone = sameAsRecipientCheckbox.checked
      ? recipientPhone
      : paymentPhoneInput.value.trim().replace(/\D/g, "");

    if (paymentPhone.length !== 10) {
      modalError.textContent = "Payment phone must be a 10-digit Ghana number.";
      modalError.classList.remove("hidden");
      return;
    }

    modalSubmitBtn.setAttribute("disabled", "true");
    modalSpinner.classList.remove("hidden");
    modalError.classList.add("hidden");

    try {
      const response = await fetch("/api/order/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bundle_id: selectedBundle.id,
          customer_phone: paymentPhone,
          recipient_phone: recipientPhone,
        }),
      });

      const data = await response.json();

      if (data.success) {
        if (data.requires_redirect && data.payment_url) {
          window.location.href = data.payment_url;
        } else {
          // Direct MoMo / Mock flow: navigate directly to order tracking screen
          window.location.href = `/order/${data.order_reference}`;
        }
      } else {
        modalError.textContent = data.error || "Failed to initiate payment. Please try again.";
        modalError.classList.remove("hidden");
        modalSubmitBtn.removeAttribute("disabled");
        modalSpinner.classList.add("hidden");
      }
    } catch (err) {
      modalError.textContent = "Network error. Please check your connection and retry.";
      modalError.classList.remove("hidden");
      modalSubmitBtn.removeAttribute("disabled");
      modalSpinner.classList.add("hidden");
    }
  });

  // Initial load
  loadBundles("mtn");
});

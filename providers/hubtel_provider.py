import base64
import requests
from typing import List, Dict, Any
from .base import BaseDataProvider, ProviderResult


class HubtelDataProvider(BaseDataProvider):
    """Hubtel Ghana Data Topup API Provider.
    
    Hubtel (SMSGH) connects directly to MTN, Telecel, and AT Ghana
    for airtime and data bundle delivery.
    """

    def __init__(self, client_id: str, client_secret: str, account_number: str = ""):
        self.client_id = client_id
        self.client_secret = client_secret
        self.account_number = account_number
        self.base_url = "https://api-topups.hubtel.com/v1"

    @property
    def name(self) -> str:
        return "hubtel"

    def _get_headers(self) -> Dict[str, str]:
        auth_str = f"{self.client_id}:{self.client_secret}"
        encoded_auth = base64.b64encode(auth_str.encode("utf-8")).decode("utf-8")
        return {
            "Authorization": f"Basic {encoded_auth}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    def fetch_bundles(self, network_code: str) -> List[Dict[str, Any]]:
        """Hubtel lists bundle products via their merchant services endpoint."""
        url = f"{self.base_url}/items?category=data&network={network_code}"
        try:
            response = requests.get(url, headers=self._get_headers(), timeout=10)
            if response.status_code == 200:
                data = response.json()
                items = data.get("data", [])
                bundles = []
                for item in items:
                    bundles.append({
                        "code": item.get("id"),
                        "name": item.get("name"),
                        "data_amount_mb": item.get("dataAmountMb", 1024),
                        "validity": item.get("validity", "Non-Expiry"),
                        "price_ghs": float(item.get("price", 0.0)),
                        "cost_ghs": float(item.get("costPrice", 0.0)),
                    })
                return bundles
        except Exception as e:
            # Fallback or log if remote endpoint is down/unconfigured
            pass

        # Return standard Ghana network fallback bundles if credentials aren't set
        from .mock_provider import MockDataProvider
        return MockDataProvider().fetch_bundles(network_code)

    def fulfill_bundle(
        self,
        recipient_phone: str,
        network_code: str,
        bundle_code: str,
        amount_mb: int,
        order_reference: str
    ) -> ProviderResult:
        """Dispatches data bundle to customer through Hubtel topup endpoint."""
        # Sanitize Ghanaian phone number to format 233XXXXXXXXX or 0XXXXXXXXX
        phone = recipient_phone.replace("+", "").strip()
        if phone.startswith("0") and len(phone) == 10:
            intl_phone = "233" + phone[1:]
        elif phone.startswith("233"):
            intl_phone = phone
        else:
            intl_phone = phone

        payload = {
            "clientReference": order_reference,
            "destination": intl_phone,
            "serviceCode": bundle_code,
            "channel": network_code.lower(),
            "amount": amount_mb,
        }

        try:
            response = requests.post(
                f"{self.base_url}/merchant-account/{self.account_number}/topup/data",
                json=payload,
                headers=self._get_headers(),
                timeout=15
            )
            data = response.json() if response.content else {}

            if response.status_code in (200, 201) and data.get("status") in ("Success", "Pending"):
                tx_id = data.get("transactionId") or data.get("hubtelTransactionId") or order_reference
                return ProviderResult(
                    success=True,
                    reference=str(tx_id),
                    message="Topup request received by Hubtel",
                    status="COMPLETED" if data.get("status") == "Success" else "PROCESSING",
                    raw_response=data
                )
            else:
                error_msg = data.get("message") or f"Hubtel error HTTP {response.status_code}"
                return ProviderResult(
                    success=False,
                    reference=None,
                    message=error_msg,
                    status="FAILED",
                    raw_response=data
                )
        except requests.RequestException as e:
            return ProviderResult(
                success=False,
                reference=None,
                message=f"Network error communicating with Hubtel: {str(e)}",
                status="FAILED",
                raw_response={"exception": str(e)}
            )

    def check_status(self, provider_reference: str) -> ProviderResult:
        try:
            url = f"{self.base_url}/transactions/{provider_reference}/status"
            res = requests.get(url, headers=self._get_headers(), timeout=10)
            data = res.json()
            is_success = data.get("status") == "Success"
            return ProviderResult(
                success=is_success,
                reference=provider_reference,
                message=data.get("message", "Status check complete"),
                status="COMPLETED" if is_success else "FAILED",
                raw_response=data
            )
        except Exception as e:
            return ProviderResult(
                success=False,
                reference=provider_reference,
                message=str(e),
                status="FAILED"
            )

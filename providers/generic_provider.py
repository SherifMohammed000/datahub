import requests
from typing import List, Dict, Any
from .base import BaseDataProvider, ProviderResult


class GenericApiDataProvider(BaseDataProvider):
    """Generic REST API Data Provider Adapter.
    
    Allows integrating any custom third-party data reseller API
    or custom microservice by supplying an endpoint URL and API Key in .env.
    """

    def __init__(self, api_url: str, api_key: str):
        self.api_url = api_url.rstrip("/")
        self.api_key = api_key

    @property
    def name(self) -> str:
        return "generic"

    def _get_headers(self) -> Dict[str, str]:
        return {
            "Authorization": f"Bearer {self.api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        }

    def fetch_bundles(self, network_code: str) -> List[Dict[str, Any]]:
        if not self.api_url:
            from .mock_provider import MockDataProvider
            return MockDataProvider().fetch_bundles(network_code)

        try:
            res = requests.get(
                f"{self.api_url}/bundles",
                params={"network": network_code},
                headers=self._get_headers(),
                timeout=10
            )
            if res.status_code == 200:
                return res.json().get("bundles", [])
        except Exception:
            pass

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
        if not self.api_url:
            from .mock_provider import MockDataProvider
            return MockDataProvider().fulfill_bundle(
                recipient_phone, network_code, bundle_code, amount_mb, order_reference
            )

        payload = {
            "order_reference": order_reference,
            "recipient": recipient_phone,
            "network": network_code,
            "bundle_code": bundle_code,
            "amount_mb": amount_mb,
        }

        try:
            res = requests.post(
                f"{self.api_url}/topup",
                json=payload,
                headers=self._get_headers(),
                timeout=15
            )
            data = res.json() if res.content else {}

            if res.status_code in (200, 201) and data.get("success", False):
                return ProviderResult(
                    success=True,
                    reference=data.get("provider_reference", order_reference),
                    message=data.get("message", "Fulfillment successful"),
                    status="COMPLETED",
                    raw_response=data
                )
            return ProviderResult(
                success=False,
                reference=None,
                message=data.get("message", f"HTTP {res.status_code} Error"),
                status="FAILED",
                raw_response=data
            )
        except requests.RequestException as e:
            return ProviderResult(
                success=False,
                reference=None,
                message=f"Connection failure: {str(e)}",
                status="FAILED",
                raw_response={"error": str(e)}
            )

    def check_status(self, provider_reference: str) -> ProviderResult:
        try:
            res = requests.get(
                f"{self.api_url}/status/{provider_reference}",
                headers=self._get_headers(),
                timeout=10
            )
            data = res.json()
            return ProviderResult(
                success=data.get("status") == "COMPLETED",
                reference=provider_reference,
                message=data.get("message", ""),
                status=data.get("status", "PENDING"),
                raw_response=data
            )
        except Exception as e:
            return ProviderResult(
                success=False,
                reference=provider_reference,
                message=str(e),
                status="FAILED"
            )

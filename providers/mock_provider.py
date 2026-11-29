import uuid
import time
from typing import List, Dict, Any
from .base import BaseDataProvider, ProviderResult


class MockDataProvider(BaseDataProvider):
    """Mock Data Provider for Ghana Telcos (MTN, Telecel, AT).
    
    Provides realistic bundle catalogues, prices, and simulated delivery
    responses without incurring real Telco charges during development and testing.
    """

    @property
    def name(self) -> str:
        return "mock"

    # Default bundle catalogue simulating Ghana market rates
    DEFAULT_CATALOGUE = {
        "mtn": [
            {"code": "MTN-1GB-NOEXP", "name": "1.0 GB Non-Expiry", "data_amount_mb": 1024, "validity": "Non-Expiry", "price_ghs": 10.00, "cost_ghs": 8.50, "popular": False},
            {"code": "MTN-2.5GB-NOEXP", "name": "2.5 GB Non-Expiry", "data_amount_mb": 2560, "validity": "Non-Expiry", "price_ghs": 22.00, "cost_ghs": 19.00, "popular": True},
            {"code": "MTN-5GB-NOEXP", "name": "5.0 GB Non-Expiry", "data_amount_mb": 5120, "validity": "Non-Expiry", "price_ghs": 40.00, "cost_ghs": 35.00, "popular": True},
            {"code": "MTN-10GB-NOEXP", "name": "10.0 GB Non-Expiry", "data_amount_mb": 10240, "validity": "Non-Expiry", "price_ghs": 75.00, "cost_ghs": 65.00, "popular": True},
            {"code": "MTN-20GB-NOEXP", "name": "20.0 GB Non-Expiry", "data_amount_mb": 20480, "validity": "Non-Expiry", "price_ghs": 140.00, "cost_ghs": 125.00, "popular": False},
            {"code": "MTN-50GB-NOEXP", "name": "50.0 GB Non-Expiry", "data_amount_mb": 51200, "validity": "Non-Expiry", "price_ghs": 320.00, "cost_ghs": 290.00, "popular": False},
            {"code": "MTN-100GB-NOEXP", "name": "100.0 GB Non-Expiry", "data_amount_mb": 102400, "validity": "Non-Expiry", "price_ghs": 580.00, "cost_ghs": 530.00, "popular": False},
        ],
        "telecel": [
            {"code": "TC-1GB-30D", "name": "1.0 GB (30 Days)", "data_amount_mb": 1024, "validity": "30 Days", "price_ghs": 9.00, "cost_ghs": 7.80, "popular": False},
            {"code": "TC-2.5GB-30D", "name": "2.5 GB (30 Days)", "data_amount_mb": 2560, "validity": "30 Days", "price_ghs": 20.00, "cost_ghs": 17.50, "popular": True},
            {"code": "TC-5GB-30D", "name": "5.0 GB (30 Days)", "data_amount_mb": 5120, "validity": "30 Days", "price_ghs": 38.00, "cost_ghs": 33.00, "popular": True},
            {"code": "TC-10GB-30D", "name": "10.0 GB (30 Days)", "data_amount_mb": 10240, "validity": "30 Days", "price_ghs": 70.00, "cost_ghs": 61.00, "popular": True},
            {"code": "TC-20GB-30D", "name": "20.0 GB (30 Days)", "data_amount_mb": 20480, "validity": "30 Days", "price_ghs": 130.00, "cost_ghs": 115.00, "popular": False},
            {"code": "TC-50GB-30D", "name": "50.0 GB (30 Days)", "data_amount_mb": 51200, "validity": "30 Days", "price_ghs": 300.00, "cost_ghs": 270.00, "popular": False},
        ],
        "at": [
            {"code": "AT-1.5GB-NOEXP", "name": "1.5 GB Big Time", "data_amount_mb": 1536, "validity": "Non-Expiry", "price_ghs": 10.00, "cost_ghs": 8.00, "popular": False},
            {"code": "AT-3GB-NOEXP", "name": "3.0 GB Big Time", "data_amount_mb": 3072, "validity": "Non-Expiry", "price_ghs": 20.00, "cost_ghs": 17.00, "popular": True},
            {"code": "AT-6GB-NOEXP", "name": "6.0 GB Big Time", "data_amount_mb": 6144, "validity": "Non-Expiry", "price_ghs": 36.00, "cost_ghs": 31.00, "popular": True},
            {"code": "AT-12GB-NOEXP", "name": "12.0 GB Big Time", "data_amount_mb": 12288, "validity": "Non-Expiry", "price_ghs": 68.00, "cost_ghs": 59.00, "popular": True},
            {"code": "AT-25GB-NOEXP", "name": "25.0 GB Big Time", "data_amount_mb": 25600, "validity": "Non-Expiry", "price_ghs": 125.00, "cost_ghs": 110.00, "popular": False},
            {"code": "AT-60GB-NOEXP", "name": "60.0 GB Big Time", "data_amount_mb": 61440, "validity": "Non-Expiry", "price_ghs": 280.00, "cost_ghs": 250.00, "popular": False},
        ],
    }

    def fetch_bundles(self, network_code: str) -> List[Dict[str, Any]]:
        network_code = network_code.lower()
        return self.DEFAULT_CATALOGUE.get(network_code, [])

    def fulfill_bundle(
        self,
        recipient_phone: str,
        network_code: str,
        bundle_code: str,
        amount_mb: int,
        order_reference: str
    ) -> ProviderResult:
        # Simulate realistic latency (e.g. Telco API handshake)
        time.sleep(0.1)

        # Allow testing failure case: numbers ending in '0000' trigger a simulated telco rejection
        if recipient_phone.endswith("0000"):
            return ProviderResult(
                success=False,
                reference=f"MOCK-ERR-{uuid.uuid4().hex[:6].upper()}",
                message="Simulated Telco Error: Recipient phone number invalid or barred from data topup",
                status="FAILED",
                raw_response={"error_code": "TELCO_DESTINATION_BARRED", "phone": recipient_phone}
            )

        provider_ref = f"MOCK-{network_code.upper()}-{uuid.uuid4().hex[:8].upper()}"
        return ProviderResult(
            success=True,
            reference=provider_ref,
            message=f"Successfully credited {amount_mb} MB to {recipient_phone} on {network_code.upper()}",
            status="COMPLETED",
            raw_response={
                "provider": "mock",
                "network": network_code,
                "recipient": recipient_phone,
                "amount_mb": amount_mb,
                "telco_transaction_id": provider_ref,
                "fulfillment_timestamp": time.time()
            }
        )

    def check_status(self, provider_reference: str) -> ProviderResult:
        return ProviderResult(
            success=True,
            reference=provider_reference,
            message="Bundle delivered successfully",
            status="COMPLETED",
            raw_response={"reference": provider_reference, "status": "DELIVERED"}
        )

    def get_account_balance(self) -> Dict[str, Any]:
        return {"balance_ghs": 9850.50, "currency": "GHS", "status": "active"}

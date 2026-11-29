import unittest
import json
from app import create_app
from extensions import db
from models import Network, Bundle, Order
from services.order_service import OrderService
from providers import get_provider
from gateways import get_gateway


class TestGhanaDataHub(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        class TestConfig:
            TESTING = True
            SECRET_KEY = "test_secret_key"
            SQLALCHEMY_DATABASE_URI = "sqlite:///:memory:"
            SQLALCHEMY_TRACK_MODIFICATIONS = False
            DATA_PROVIDER = "mock"
            PAYMENT_GATEWAY = "mock"
            BRAND_NAME = "DataHub Ghana Test"

        cls.app = create_app(TestConfig)
        cls.client = cls.app.test_client()

    def setUp(self):
        self.app_context = self.app.app_context()
        self.app_context.push()

    def tearDown(self):
        self.app_context.pop()

    def test_phone_validation_and_prefix_detection(self):
        """Test Ghana phone validation and telco network prefix recognition."""
        # MTN numbers
        self.assertEqual(OrderService.detect_network_from_phone("0244123456"), "mtn")
        self.assertEqual(OrderService.detect_network_from_phone("0551234567"), "mtn")
        self.assertEqual(OrderService.detect_network_from_phone("+233591234567"), "mtn")

        # Telecel numbers
        self.assertEqual(OrderService.detect_network_from_phone("0201234567"), "telecel")
        self.assertEqual(OrderService.detect_network_from_phone("0509876543"), "telecel")

        # AT (AirtelTigo) numbers
        self.assertEqual(OrderService.detect_network_from_phone("0271234567"), "at")
        self.assertEqual(OrderService.detect_network_from_phone("0265554443"), "at")

        # Valid vs invalid phone
        valid, phone = OrderService.validate_ghana_phone("024 123 4567")
        self.assertTrue(valid)
        self.assertEqual(phone, "0241234567")

        invalid, _ = OrderService.validate_ghana_phone("12345")
        self.assertFalse(invalid)

    def test_networks_endpoint(self):
        """Test GET /api/networks returns MTN, Telecel, and AT."""
        res = self.client.get("/api/networks")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data["success"])
        codes = [net["code"] for net in data["networks"]]
        self.assertIn("mtn", codes)
        self.assertIn("telecel", codes)
        self.assertIn("at", codes)

    def test_bundles_endpoint(self):
        """Test GET /api/bundles?network=mtn returns bundle list with prices."""
        res = self.client.get("/api/bundles?network=mtn")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data["success"])
        self.assertTrue(len(data["bundles"]) > 0)
        
        # Verify first bundle has data amount and price
        b = data["bundles"][0]
        self.assertIn("price_ghs", b)
        self.assertIn("price_formatted", b)
        self.assertIn("volume_label", b)

    def test_order_creation_and_fulfillment_pipeline(self):
        """Test complete flow: Create order -> Mock Gateway MoMo -> Mock Provider Fulfillment."""
        bundle = Bundle.query.first()
        self.assertIsNotNone(bundle)

        payload = {
            "bundle_id": bundle.id,
            "customer_phone": "0244123456",
            "recipient_phone": "0244123456",
        }

        res = self.client.post("/api/order/create", json=payload)
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data["success"])
        order_ref = data["order_reference"]
        self.assertTrue(order_ref.startswith("ORD-GH-"))

        # Verify order in DB transitioned to COMPLETED in mock environment
        order = Order.query.filter_by(reference=order_ref).first()
        self.assertIsNotNone(order)
        self.assertEqual(order.status, Order.STATUS_COMPLETED)
        self.assertIsNotNone(order.paid_at)
        self.assertIsNotNone(order.fulfilled_at)
        self.assertTrue(order.provider_reference.startswith("MOCK-"))

    def test_order_status_endpoint(self):
        """Test GET /api/order/status/<reference> endpoint."""
        order = Order.query.first()
        res = self.client.get(f"/api/order/status/{order.reference}")
        self.assertEqual(res.status_code, 200)
        data = res.get_json()
        self.assertTrue(data["success"])
        self.assertEqual(data["order"]["reference"], order.reference)

    def test_provider_swappability(self):
        """Verify providers implement the BaseDataProvider interface."""
        mock_p = get_provider("mock")
        self.assertEqual(mock_p.name, "mock")
        bundles = mock_p.fetch_bundles("mtn")
        self.assertTrue(len(bundles) > 0)

        res = mock_p.fulfill_bundle("0244123456", "mtn", "MTN-1GB-NOEXP", 1024, "ORD-TEST-123")
        self.assertTrue(res.success)
        self.assertEqual(res.status, "COMPLETED")

    def test_gateway_swappability(self):
        """Verify gateways implement the BasePaymentGateway interface."""
        mock_g = get_gateway("mock")
        self.assertEqual(mock_g.name, "mock")
        init_res = mock_g.initialize_payment("ORD-TEST", 15.0, "0244123456", "mtn", "http://test")
        self.assertTrue(init_res.success)
        self.assertIn("0244123456", init_res.instructions)


if __name__ == "__main__":
    unittest.main()

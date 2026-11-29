from flask import Flask, render_template, request, jsonify, redirect, url_for
from config import Config
from extensions import db
from models import Network, Bundle, Order, AuditLog
from services.order_service import OrderService
from gateways import get_gateway
from providers import get_provider


def create_app(config_class=Config):
    app = Flask(__name__)
    app.config.from_object(config_class)

    # Initialize extensions
    db.init_app(app)

    # Auto-initialize database tables and seed data if needed
    with app.app_context():
        db.create_all()
        # Seed default networks if database is fresh
        if not Network.query.first():
            from seeds import seed_database
            seed_database()

    # -------------------------------------------------------------
    # WEB PAGES (Mobile-First HTML Templates)
    # -------------------------------------------------------------
    @app.route("/")
    def index():
        """Mobile-first home page with network selector and bundle list."""
        networks = Network.query.filter_by(is_active=True).order_by(Network.display_order).all()
        return render_template("index.html", networks=networks)

    @app.route("/order/<reference>")
    def order_view(reference):
        """Order tracking page with live status and progress stepper."""
        order = Order.query.filter_by(reference=reference).first_or_404()
        return render_template("order_status.html", order=order)

    @app.route("/admin")
    def admin_dashboard():
        """Mobile-friendly order overview dashboard."""
        orders = Order.query.order_by(Order.created_at.desc()).limit(50).all()
        return render_template("admin.html", orders=orders)

    # -------------------------------------------------------------
    # REST API ENDPOINTS
    # -------------------------------------------------------------
    @app.route("/api/networks", methods=["GET"])
    def get_networks():
        """Returns list of active Ghana networks (MTN, Telecel, AT)."""
        networks = Network.query.filter_by(is_active=True).order_by(Network.display_order).all()
        return jsonify({
            "success": True,
            "networks": [net.to_dict() for net in networks]
        })

    @app.route("/api/bundles", methods=["GET"])
    def get_bundles():
        """Returns bundle list and live prices pulled from the endpoint/provider."""
        network_code = request.args.get("network", "mtn").lower()
        network = Network.query.filter_by(code=network_code, is_active=True).first()

        if not network:
            return jsonify({"success": False, "error": f"Network '{network_code}' not found"}), 404

        # Query bundles for this network
        bundles = Bundle.query.filter_by(network_id=network.id, is_active=True).order_by(
            Bundle.display_order, Bundle.data_amount_mb
        ).all()

        return jsonify({
            "success": True,
            "network": network.to_dict(),
            "bundles": [b.to_dict() for b in bundles]
        })

    @app.route("/api/order/create", methods=["POST"])
    def create_order():
        """Initiates a data bundle purchase and starts MoMo payment flow."""
        data = request.get_json() or {}
        bundle_id = data.get("bundle_id")
        customer_phone = data.get("customer_phone")
        recipient_phone = data.get("recipient_phone") or customer_phone

        if not bundle_id or not customer_phone:
            return jsonify({"success": False, "error": "bundle_id and customer_phone are required"}), 400

        callback_url = url_for("order_view", reference="CALLBACK_REF", _external=True)

        success, result = OrderService.create_order(
            bundle_id=int(bundle_id),
            customer_phone=customer_phone,
            recipient_phone=recipient_phone,
            callback_url=callback_url
        )

        if not success:
            return jsonify({"success": False, "error": result.get("error", "Order failed")}), 400

        return jsonify({
            "success": True,
            "order_reference": result["order_reference"],
            "status": result["status"],
            "amount_ghs": result["amount_ghs"],
            "payment_url": result.get("payment_url"),
            "requires_redirect": result.get("requires_redirect", False),
            "instructions": result.get("instructions", ""),
        })

    @app.route("/api/order/status/<reference>", methods=["GET"])
    def order_status(reference):
        """Polling endpoint for order tracking status."""
        order = Order.query.filter_by(reference=reference).first()
        if not order:
            return jsonify({"success": False, "error": "Order not found"}), 404

        return jsonify({
            "success": True,
            "order": order.to_dict()
        })

    @app.route("/api/sync-bundles/<network_code>", methods=["POST"])
    def sync_bundles(network_code):
        """Administrative endpoint to refresh bundle prices from provider."""
        updated = OrderService.sync_bundles_from_provider(network_code)
        return jsonify({
            "success": True,
            "message": f"Updated {updated} bundles for {network_code.upper()} from provider."
        })

    # -------------------------------------------------------------
    # PAYMENT GATEWAY WEBHOOKS
    # -------------------------------------------------------------
    @app.route("/webhook/payment/<gateway_name>", methods=["POST"])
    def payment_webhook(gateway_name):
        """Receives payment callbacks from Paystack, Hubtel, or other gateways."""
        gateway = get_gateway(gateway_name)
        payload = request.get_json(silent=True) or {}
        headers = dict(request.headers)

        result = gateway.handle_webhook(payload, headers)
        
        if result.success and result.order_reference:
            OrderService.process_payment_success(
                order_reference=result.order_reference,
                gateway_reference=result.gateway_reference
            )
            return jsonify({"status": "processed", "order": result.order_reference}), 200

        return jsonify({"status": "received", "message": result.message}), 200

    return app


if __name__ == "__main__":
    app = create_app()
    # Runs locally on port 5000
    app.run(host="0.0.0.0", port=5000, debug=True)

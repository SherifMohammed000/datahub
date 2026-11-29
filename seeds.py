from extensions import db
from models import Network, Bundle
from providers import get_provider


def seed_database():
    """Seed Ghana Telcos and default data bundle packages."""
    print("Seeding Ghana Telco networks and bundles...")

    networks_data = [
        {
            "code": "mtn",
            "name": "MTN Ghana",
            "tagline": "Everywhere you go",
            "primary_color": "#FFCC00",
            "secondary_color": "#000000",
            "prefixes": "024,025,053,054,055,059",
            "display_order": 1,
        },
        {
            "code": "telecel",
            "name": "Telecel Ghana",
            "tagline": "Connecting the future",
            "primary_color": "#E60000",
            "secondary_color": "#FFFFFF",
            "prefixes": "020,050",
            "display_order": 2,
        },
        {
            "code": "at",
            "name": "AT (AirtelTigo)",
            "tagline": "Life is simple",
            "primary_color": "#005696",
            "secondary_color": "#FFFFFF",
            "prefixes": "026,027,056,057",
            "display_order": 3,
        },
    ]

    for net_info in networks_data:
        net = Network.query.filter_by(code=net_info["code"]).first()
        if not net:
            net = Network(**net_info)
            db.session.add(net)
            db.session.commit()
            print(f"Added network: {net.name}")
        else:
            net.name = net_info["name"]
            net.tagline = net_info["tagline"]
            net.primary_color = net_info["primary_color"]
            net.secondary_color = net_info["secondary_color"]
            net.prefixes = net_info["prefixes"]
            db.session.commit()

        # Seed bundles for this network from the active provider
        provider = get_provider()
        bundle_list = provider.fetch_bundles(net.code)
        
        for item in bundle_list:
            existing = Bundle.query.filter_by(network_id=net.id, code=item["code"]).first()
            if not existing:
                b = Bundle(
                    network_id=net.id,
                    code=item["code"],
                    name=item["name"],
                    data_amount_mb=item.get("data_amount_mb", 1024),
                    validity_type=item.get("validity", "Non-Expiry"),
                    price_ghs=item["price_ghs"],
                    cost_ghs=item.get("cost_ghs", item["price_ghs"]),
                    is_popular=item.get("popular", False),
                    is_active=True,
                )
                db.session.add(b)
        db.session.commit()

    print("Database seeding completed successfully.")


if __name__ == "__main__":
    from app import create_app
    app = create_app()
    with app.app_context():
        db.create_all()
        seed_database()

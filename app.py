"""
app.py
------
Flask application factory. Wires together config, the database, the
products blueprint, and the (optional) server-rendered frontend route.

Run locally with:
    flask --app app run --debug
or:
    python app.py
"""

import os

from flask import Flask, render_template, jsonify
#from flask_migrate import Migrate

from config import get_config
from models import db
from routes.products import products_bp


def create_app(config_object=None):
    app = Flask(__name__)
    app.config.from_object(config_object or get_config())

    # --- Extensions ------------------------------------------------------
    db.init_app(app)
    #Migrate(app, db)

    # --- Blueprints --------------------------------------------------------
    app.register_blueprint(products_bp)

    # --- Frontend route ------------------------------------------------
    @app.route("/")
    def index():
        """Serve the bonus vanilla-JS frontend (templates/index.html)."""
        return render_template("index.html")

    # --- Health check (useful for Render health checks / uptime pings) --
    @app.route("/health")
    def health():
        return jsonify({"status": "ok"})

    # --- Centralized error handlers -------------------------------------
    @app.errorhandler(404)
    def not_found(e):
        return jsonify({"error": "Resource not found."}), 404

    @app.errorhandler(500)
    def server_error(e):
        # In production we don't want to leak internal exception details
        # to API clients; log it server-side and return a generic message.
        app.logger.exception("Unhandled server error")
        return jsonify({"error": "Internal server error."}), 500

    return app


# Module-level `app` so `flask run` / gunicorn (`gunicorn app:app`) both work.
app = create_app()

if __name__ == "__main__":
    debug = os.environ.get("FLASK_ENV", "development") == "development"
    app.run(debug=debug, host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))

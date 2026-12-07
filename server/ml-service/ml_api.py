
import hmac
import os
from pathlib import Path

from flask import Flask, request, jsonify
from kalinga_evaluator import KalingaEvaluator

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_DIR = Path(os.environ.get("MODEL_DIR", BASE_DIR / "model"))
API_KEY = os.environ.get("DISTILBERT_API_KEY", "")

evaluator = KalingaEvaluator(MODEL_DIR)

if os.environ.get("NODE_ENV") == "production" and not API_KEY:
    raise RuntimeError("DISTILBERT_API_KEY must be configured in production.")


def authorize_request():
    if not API_KEY:
        return None
    supplied_key = request.headers.get("X-API-Key", "")
    if not hmac.compare_digest(supplied_key, API_KEY):
        return jsonify({"error": "Unauthorized."}), 401
    return None


@app.route("/health", methods=["GET"])
def health():
    return jsonify({
        "status": "online",
        "model": "Kalinga DistilBERT",
        "categories": evaluator.labels
    })


@app.route("/classify", methods=["POST"])
def classify():
    authorization_error = authorize_request()
    if authorization_error:
        return authorization_error

    data = request.get_json(silent=True)

    if not isinstance(data, dict) or not isinstance(data.get("text"), str) or not data["text"].strip():
        return jsonify({"error": "A nonempty text string is required."}), 400

    try:
        results = evaluator.classify(data["text"])
    except Exception:
        app.logger.exception("DistilBERT classification failed.")
        return jsonify({"error": "DistilBERT classification is unavailable."}), 503

    return jsonify({"success": True, "results": results})


if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "5001")),
        debug=False,
    )

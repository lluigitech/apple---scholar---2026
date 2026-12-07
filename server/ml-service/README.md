# DistilBERT inference service

The service loads the trained model from `MODEL_DIR` (default: `server/model`)
and exposes `/health` and `/classify`. It is called by the Node backend; do not
make it publicly accessible without configuring `DISTILBERT_API_KEY`.

## Render deployment

Create a **Private Service** from this repository:

- Root directory: `server/ml-service`
- Runtime: Python
- Build command: `pip install -r requirements.txt`
- Start command: `gunicorn --bind 0.0.0.0:$PORT --workers 1 --threads 4 --timeout 120 ml_api:app`
- Instance: 1 CPU / 2 GB RAM
- Persistent disk: mount at `/var/data`, size 1 GB

The model weights are intentionally not stored in Git because the safetensors
file is larger than GitHub's regular file limit. Copy the contents of
`server/model` to `/var/data/model` on the persistent disk before the first
deploy, then set `MODEL_DIR=/var/data/model`.

Set `NODE_ENV=production` and a strong `DISTILBERT_API_KEY` on the inference
service. Set the same key on the Node backend, plus
`DISTILBERT_API_URL=http://<private-service-host>:<port>` and
`ENABLE_DISTILBERT_HYBRID_V1=false` until the model health check, authenticated
classification request, and submission preview are verified. Enable the flag
only after those checks pass.

Render's listed compute price for 1 CPU / 2 GB is US$25/month. A 1 GB persistent
disk is US$0.25/month. Prices can change and exclude tax and exchange fees.

## Local development

Install dependencies with `pip install -r requirements.txt`, ensure the model
is present in `server/model`, then run `python ml_api.py`. Local API-key
authentication is optional; production requires the key.

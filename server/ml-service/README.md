# DistilBERT inference service

The service loads the trained model from `MODEL_DIR` (default: `server/model`)
and exposes `/health` and `/classify`. It is called by the Node backend; do not
make it publicly accessible without configuring `DISTILBERT_API_KEY`.

## Render deployment

The Node backend's [Dockerfile](../Dockerfile) only starts Node; it does not
start this Python API. Deploy this as a separate **Private Service**:

- Root directory: `server/ml-service`
- Runtime: Python
- Build command: `pip install -r requirements.txt`
- Start command: `gunicorn --bind 0.0.0.0:$PORT --workers 1 --threads 4 --timeout 120 ml_api:app`
- Instance: 1 CPU / 2 GB RAM
- Persistent disk: mount at `/var/data`, size 1 GB

The model files are not tracked in Git, and `model.safetensors` is larger than
GitHub's regular file limit. Copy the contents of the local `server/model`
directory to `/var/data/model` on the persistent disk before the first deploy,
then set `MODEL_DIR=/var/data/model`. Without those files, the process logs
`DistilBERT model initialization failed`, `/health` returns
`MODEL_LOAD_FAILED`, and classification responds with HTTP 503.

Set `NODE_ENV=production` and a strong `DISTILBERT_API_KEY` on the inference
service. Set the same key on the Node backend, plus
`DISTILBERT_API_URL=http://<private-service-name>:<port>` on the Node backend.
Use the Render private network address and the Python service's configured
`PORT`, not `127.0.0.1`; in separate Render services, loopback points back to
the Node container. Keep `ENABLE_DISTILBERT_HYBRID_V1=false` until the model
health check, authenticated classification request, and submission preview are
verified. Enable the flag only after those checks pass.

The Node backend's admin-only diagnostic endpoint is
`GET /api/submission/evaluation-health`. It checks the configured model API and
reports whether the model is online, the configured service host, and
classified upstream errors without exposing the API key. Model failures are
logged by the Python service; the Node logs include upstream status/error code.

Do not configure the legacy keyword scorer as a fallback. It uses different
scoring semantics and cannot produce valid DistilBERT category results.

Render's listed compute price for 1 CPU / 2 GB is US$25/month. A 1 GB persistent
disk is US$0.25/month. Prices can change and exclude tax and exchange fees.

## Local development

Install dependencies with `pip install -r requirements.txt`, ensure the model
is present in `server/model`, then start the service in a separate terminal
from the Node backend:

```powershell
Set-Location server\ml-service
.\.venv\Scripts\python.exe ml_api.py
```

The local API listens on `127.0.0.1:5001` by default. Check
`http://127.0.0.1:5001/health` and confirm it returns `"status":"online"`
before running a letter evaluation. Set `HOST` or `PORT` only when your local
setup requires a different bind address or port. Local API-key authentication
is optional; production requires the key.

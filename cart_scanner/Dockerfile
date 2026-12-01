# cart_scanner/Dockerfile — the AI list scanner (FastAPI + Gemini).
# Built by .github/workflows/list_scanner.yml into the image
# nsadmin1/list_scanner, and run as the `list_scanner` container in
# devops/docker/docker-compose.prod.yml on port 5100, behind
# listscanner.nityasamagri.in (devops/nginx/sites/list_scanner.conf).
# No secret is baked in: the Gemini key is given to the container at runtime.

FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

COPY requirements.txt .
RUN pip install -r requirements.txt

COPY src/ ./src/

# Run as a normal user, not root.
RUN useradd --create-home --uid 10002 scanner
USER scanner

EXPOSE 5100

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:5100/health', timeout=4).status == 200 else 1)"

CMD ["uvicorn", "--factory", "src.api:create_app", "--host", "0.0.0.0", "--port", "5100", "--workers", "2", "--proxy-headers", "--forwarded-allow-ips", "*"]

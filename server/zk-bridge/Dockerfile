FROM python:3.13-slim
RUN pip install --no-cache-dir pyzk==0.9 tzdata
COPY bridge.py /app/bridge.py
USER nobody
CMD ["python", "-u", "/app/bridge.py"]

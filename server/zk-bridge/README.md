# Attendance machine bridge

The shop's ZKTeco VF300 face terminal (192.168.1.201, port 4370) speaks the ZK protocol. `bridge.py` reads it with
[pyzk](https://github.com/fananimi/pyzk) and answers n8n over HTTP. It is **read-only**: it never clears logs, deletes
users or changes settings on the machine.

Install or update (on the server, no sudo): `bash server/zk-bridge/install.sh [device ip]`.
The container `static-zk-bridge` shares the n8n container's network, so n8n reaches it at `http://127.0.0.1:8370` and
nothing is opened on the LAN. If the n8n container is recreated (an n8n update), run `install.sh` again.

Check it: `docker exec n8n wget -qO- http://127.0.0.1:8370/info`

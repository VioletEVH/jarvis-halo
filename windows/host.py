"""Serve only while the JarvisHalo window holds the input pipe open."""
from pathlib import Path
import sys
import threading

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from server import Server, ENTRY
import narrator


def run():
    try:
        service = Server(18476 if sys.argv[1:] == ["--check"] else 18475)
    except OSError:
        print('busy', flush=True)
        return
    with service:
        api = narrator.catalog()
        if not api.get('offline') or not api.get('available'):
            print('voice', flush=True)
            return
        thread = threading.Thread(target=service.serve_forever, args=(.12,), daemon=True)
        thread.start()
        print(service.origin + ENTRY, flush=True)
        sys.stdin.buffer.read(1)
        service.shutdown()
        with service.lock:
            for event in service.tasks.values():
                event.set()


if __name__ == '__main__':
    run()

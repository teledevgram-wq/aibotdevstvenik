#!/usr/bin/env python3
import argparse
import json
import os
import subprocess
import sys
import threading


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Управление Minecraft-ботом AIde_vstvenik из Python консоли"
    )
    parser.add_argument("--host", default="127.0.0.1", help="IP/домен сервера")
    parser.add_argument("--port", default=25565, type=int, help="Порт сервера")
    parser.add_argument("--version", default="1.20.1", help="Версия сервера Minecraft")
    parser.add_argument("--username", default="AIde_vstvenik", help="Ник бота")
    return parser


def stream_reader(pipe, prefix: str):
    for raw_line in iter(pipe.readline, ""):
        line = raw_line.strip()
        if not line:
            continue
        try:
            payload = json.loads(line)
            msg_type = payload.get("type", "status")
            message = payload.get("message", line)
            if msg_type == "error":
                print(f"[BOT/ERROR] {message}")
            else:
                print(f"[BOT] {message}")
        except json.JSONDecodeError:
            print(f"{prefix}{line}")


def send_command(proc: subprocess.Popen, text: str):
    payload = json.dumps({"type": "command", "text": text}, ensure_ascii=False)
    proc.stdin.write(payload + "\n")
    proc.stdin.flush()


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()

    env = os.environ.copy()
    env["MC_HOST"] = args.host
    env["MC_PORT"] = str(args.port)
    env["MC_VERSION"] = args.version
    env["MC_USERNAME"] = args.username

    try:
        proc = subprocess.Popen(
            ["node", "minecraft_bot.js"],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            env=env,
        )
    except FileNotFoundError:
        print("Ошибка: Node.js не найден. Установи Node.js и попробуй снова.")
        return 1

    out_thread = threading.Thread(target=stream_reader, args=(proc.stdout, ""), daemon=True)
    err_thread = threading.Thread(target=stream_reader, args=(proc.stderr, "[NODE] "), daemon=True)
    out_thread.start()
    err_thread.start()

    print("Бот запускается... Команды: 'Найди oak_planks', 'Найти и сломай oak_planks', 'хватит', 'выход'.")

    try:
        while True:
            user_input = input("> ").strip()
            if not user_input:
                continue

            lowered = user_input.lower()
            if lowered in {"выход", "exit", "quit"}:
                send_command(proc, "хватит")
                break

            send_command(proc, user_input)
    except KeyboardInterrupt:
        print("\nОстановка по Ctrl+C...")
    finally:
        if proc.poll() is None:
            proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()

    print("Готово.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

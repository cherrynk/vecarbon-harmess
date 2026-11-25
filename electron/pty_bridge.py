"""Byte bridge between a real PTY and the desktop app.

stdin/stdout carry terminal bytes. fd 3 receives newline-delimited JSON
resize messages: {"cols": 80, "rows": 24}
"""

import json
import os
import select
import signal
import struct
import sys

try:
    import fcntl
    import pty
    import termios
except ImportError:
    sys.stderr.write('当前系统没有可用的 PTY。\n')
    raise SystemExit(1)


def positive(name, default, upper):
    try:
        value = int(os.environ.get(name, ''))
    except (TypeError, ValueError):
        return default
    if value < 2 or value > upper:
        return default
    return value


def set_size(fd, rows, cols):
    fcntl.ioctl(fd, termios.TIOCSWINSZ, struct.pack('HHHH', rows, cols, 0, 0))


def write_all(fd, data):
    view = memoryview(data)
    while view:
        written = os.write(fd, view)
        view = view[written:]


def main():
    cwd = os.environ.get('VECARBON_CWD') or os.getcwd()
    rows = positive('VECARBON_ROWS', 24, 300)
    cols = positive('VECARBON_COLS', 80, 500)
    shell = os.environ.get('SHELL') or '/bin/zsh'
    if not os.path.isfile(shell):
        shell = '/bin/zsh' if os.path.isfile('/bin/zsh') else '/bin/bash'

    env = os.environ.copy()
    for key in ('VECARBON_CWD', 'VECARBON_ROWS', 'VECARBON_COLS'):
        env.pop(key, None)
    env['TERM'] = 'xterm-256color'
    env['COLORTERM'] = 'truecolor'

    child_pid, master = pty.fork()
    if child_pid == 0:
        try:
            os.close(3)
        except OSError:
            pass
        try:
            os.chdir(cwd)
        except OSError:
            pass
        try:
            set_size(0, rows, cols)
        except OSError:
            pass
        try:
            os.execvpe(shell, [shell, '-i'], env)
        except OSError as exc:
            message = f'无法启动 shell：{exc}\n'.encode()
            try:
                os.write(2, message)
            except OSError:
                pass
            os._exit(127)

    try:
        set_size(master, rows, cols)
    except OSError:
        pass

    try:
        os.fstat(3)
        control_fd = 3
    except OSError:
        control_fd = None

    stdin_fd = sys.stdin.fileno()
    stdout_fd = sys.stdout.fileno()
    control_buf = b''

    def stop(_signum, _frame):
        try:
            os.kill(child_pid, signal.SIGHUP)
        except OSError:
            pass
        try:
            os.close(master)
        except OSError:
            pass

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGHUP, stop)

    def apply_resize(raw):
        try:
            message = json.loads(raw.decode('utf-8'))
            next_cols = int(message['cols'])
            next_rows = int(message['rows'])
        except (ValueError, KeyError, TypeError, json.JSONDecodeError):
            return
        if not (2 <= next_cols <= 500 and 2 <= next_rows <= 300):
            return
        try:
            set_size(master, next_rows, next_cols)
        except OSError:
            return
        try:
            os.kill(child_pid, signal.SIGWINCH)
        except OSError:
            pass

    while True:
        watch = [master, stdin_fd]
        if control_fd is not None:
            watch.append(control_fd)
        try:
            readable, _, _ = select.select(watch, [], [])
        except (InterruptedError, OSError):
            break

        if master in readable:
            try:
                data = os.read(master, 65536)
            except OSError:
                break
            if not data:
                break
            try:
                write_all(stdout_fd, data)
            except OSError:
                break

        if stdin_fd in readable:
            try:
                data = os.read(stdin_fd, 65536)
            except OSError:
                break
            if not data:
                try:
                    os.kill(child_pid, signal.SIGHUP)
                except OSError:
                    pass
                break
            try:
                write_all(master, data)
            except OSError:
                break

        if control_fd is not None and control_fd in readable:
            try:
                chunk = os.read(control_fd, 4096)
            except OSError:
                control_fd = None
                chunk = b''
            if not chunk:
                control_fd = None
            else:
                control_buf = (control_buf + chunk)[-8192:]
                while b'\n' in control_buf:
                    line, control_buf = control_buf.split(b'\n', 1)
                    apply_resize(line)

    try:
        os.close(master)
    except OSError:
        pass
    try:
        _pid, status = os.waitpid(child_pid, 0)
    except ChildProcessError:
        status = 0
    if os.WIFEXITED(status):
        code = os.WEXITSTATUS(status)
    elif os.WIFSIGNALED(status):
        code = 128 + os.WTERMSIG(status)
    else:
        code = 0
    raise SystemExit(code)


if __name__ == '__main__':
    main()

import { randomUUID } from "node:crypto";
import { WebSocket } from "ws";
export class CommandGateway {
  sockets = new Map<string, WebSocket>();
  pending = new Map<
    string,
    {
      socket: WebSocket;
      resolve: (p: any) => void;
      reject: (e: Error) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  connected(charger: string) {
    return this.sockets.get(charger)?.readyState === WebSocket.OPEN;
  }
  attach(charger: string, ws: WebSocket) {
    this.sockets.set(charger, ws);
  }
  detach(charger: string, ws: WebSocket) {
    if (this.sockets.get(charger) === ws) this.sockets.delete(charger);
    for (const [id, item] of this.pending)
      if (item.socket === ws) {
        clearTimeout(item.timer);
        this.pending.delete(id);
        item.reject(
          new Error("Charger disconnected; command outcome is unknown"),
        );
      }
  }
  response(ws: WebSocket, frame: any): boolean {
    if (!Array.isArray(frame) || ![3, 4].includes(frame[0])) return false;
    const item = this.pending.get(frame[1]);
    if (!item || item.socket !== ws) return false;
    if (
      (frame[0] === 3 &&
        (frame.length !== 3 ||
          typeof frame[2] !== "object" ||
          frame[2] === null ||
          Array.isArray(frame[2]))) ||
      (frame[0] === 4 && frame.length !== 5)
    ) {
      return true;
    }
    clearTimeout(item.timer);
    this.pending.delete(frame[1]);
    if (frame[0] === 4)
      item.reject(new Error("Charger returned an OCPP command error"));
    else item.resolve(frame[2]);
    return true;
  }
  async send(
    charger: string,
    action: string,
    payload: unknown,
    id = randomUUID(),
  ) {
    const socket = this.sockets.get(charger);
    if (!socket || socket.readyState !== WebSocket.OPEN)
      throw new Error("Charger is disconnected");
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Charger command timed out; outcome is unknown"));
      }, 8000);
      this.pending.set(id, { socket, resolve, reject, timer });
      socket.send(JSON.stringify([2, id, action, payload]), (error) => {
        if (error) {
          clearTimeout(timer);
          this.pending.delete(id);
          reject(error);
        }
      });
    });
  }
}

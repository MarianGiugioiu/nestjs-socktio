import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { v4 as uuidv4 } from 'uuid';

function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryString = Buffer.from(base64, 'base64').toString('binary');
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

@WebSocketGateway({
  cors: {
    origin: 'http://localhost:8100', // Allow requests from your React app
    methods: ['GET', 'POST'],
    credentials: true,
  },
})
export class ChatGateway implements OnGatewayInit, OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server: Server;
  private users: Record<string, {
    name?: string,
    publicKey?: string
  }> = {};
  private rooms: Record<string, {
    id: string,
    admin: string,
    name: string,
    participants: string[]
  }> = {};

  afterInit(server: Server) {
    console.log('Socket server initialized');
  }

  handleConnection(client: Socket) {
    console.log(`Client connected: ${client.id}`);
    this.users[client.id] = { name: '' };
    client.emit('userConnected', client.id);
  }

  handleDisconnect(client: Socket) {
    console.log(`Client disconnected: ${client.id}`);
    delete this.users[client.id];
    for (let room in this.rooms) {
      if (this.rooms[room].participants.includes(client.id)) {
        this.rooms[room].participants = this.rooms[room].participants.filter((id) => id !== client.id);
        client.to(room).emit('participantLeft', client.id);
        client.leave(room);
        if (this.rooms[room].participants.length === 0) {
          delete this.rooms[room];
        }
      }
    }
  }

  @SubscribeMessage('storePublicKey')
  storePublicKey(client: Socket, publicKey: string) {
    this.users[client.id].publicKey = publicKey;
  }

  @SubscribeMessage('changeName')
  changeName(client: Socket, name: string) {
    this.users[client.id].name = name;
    Object.keys(this.rooms).forEach(key => {
      const room = this.rooms[key];
      if (room.participants.includes(client.id)) {
        client.to(key).emit('updateName', { id: client.id, name });
      }
    })
  }

  @SubscribeMessage('createRoom')
  handleCreateRoom(client: Socket, room: string): void {
    const roomId = uuidv4();
    this.rooms[roomId] = {
      id: roomId,
      admin: client.id,
      name: room,
      participants: [client.id]
    };

    client.join(roomId);
    const participant = {
      ...this.users[client.id],
      id: client.id
    }
    client.emit('createdRoom', { room: this.rooms[roomId], participant });
  }

  // Join a room
  @SubscribeMessage('joinRoom')
  handleJoinRoom(client: Socket, roomId: string): void {
    if (!this.rooms[roomId]) {
      client.emit('roomNotFound');
      return;
    }

    this.rooms[roomId].participants.push(client.id);
    client.join(roomId);

    const participants = [];
    this.rooms[roomId].participants.forEach(item => {
      participants.push({
        ...this.users[item],
        id: item
      })
    })
    const newParticipant = {
      ...this.users[client.id],
      id: client.id
    }

    client.emit('joinedRoom', { room: this.rooms[roomId], participants });
    client.to(roomId).emit('participantEntered', newParticipant);
  }

  // Leave a room
  @SubscribeMessage('leaveRoom')
  handleLeaveRoom(client: Socket, roomId: string): void {
    // Remove the client from the room
    this.rooms[roomId].participants = this.rooms[roomId].participants.filter((id) => id !== client.id);

    // Notify the room about the client leaving
    client.to(roomId).emit('participantLeft', client.id);

    // If the room is empty, delete it
    if (this.rooms[roomId].participants.length === 0) {
      delete this.rooms[roomId];
    }

    client.leave(roomId);
  }

  // Broadcast message to a room
  @SubscribeMessage('sendMessage')
  handleSendMessage(client: Socket, { room, encryptedMessages, timestamp }: { room: string, encryptedMessages: Record<string, string>, timestamp: number }): void {
    // encryptedMessages is an object where the key is the recipient's socket ID and the value is the encrypted message
    if (this.rooms[room]) {
      // Send the encrypted message to each recipient in the room
      this.rooms[room].participants.forEach((recipientId) => {
        const encryptedMessage = encryptedMessages[recipientId];
        if (encryptedMessage) {
          this.server.to(recipientId).emit('receiveMessage', { from: client.id, message: encryptedMessage, timestamp });
        }
      });
    }
  }
}

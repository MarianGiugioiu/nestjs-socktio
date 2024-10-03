import {
  WebSocketGateway,
  WebSocketServer,
  SubscribeMessage,
  OnGatewayInit,
  OnGatewayConnection,
  OnGatewayDisconnect,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';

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
    origin: 'http://localhost:3000', // Allow requests from your React app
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
  private rooms: Record<string, string[]> = {};

  afterInit(server: Server) {
    console.log('Socket server initialized');
  }

  handleConnection(client: Socket) {
    console.log(`Client connected: ${client.id}`);
    this.users[client.id] = {name: ''};
  }

  handleDisconnect(client: Socket) {
    console.log(`Client disconnected: ${client.id}`);
    delete this.users[client.id];
    for (let room in this.rooms) {
      if (this.rooms[room].includes(client.id)) {

        this.rooms[room] = this.rooms[room].filter((id) => id !== client.id);
      }
      client.leave(room);
    }
  }

  @SubscribeMessage('storePublicKey')
  storePublicKey(client: Socket, publicKey: string) {
    this.users[client.id].publicKey = publicKey;
  }

  @SubscribeMessage('changeName')
  changeName(client: Socket, name: string) {
    this.users[client.id].name = name;
    Object.values(this.rooms).forEach(room => {
      if (room.includes(client.id)) {
        client.to(room).emit('updateName', {id: client.id, name});
      }
    })
  }

  // Join a room
  @SubscribeMessage('joinRoom')
  handleJoinRoom(client: Socket, room: string): void {
    // If the room doesn't exist, create it
    if (!this.rooms[room]) {
      this.rooms[room] = [];
    }

    // Add the new client to the room
    this.rooms[room].push(client.id);

    // Join the room in Socket.IO
    client.join(room);

    // Notify the rest of the room about the new client
    const participants = [];
    this.rooms[room].forEach(item => {
      participants.push({
        ...this.users[item],
        id: item
      })
    })
    const newParticipant = {
      ...this.users[client.id],
      id: client.id
    }
    
    client.emit('joinedRoom', { id: client.id, participants });
    client.to(room).emit('participantEntered', newParticipant);
  }

  // Leave a room
  @SubscribeMessage('leaveRoom')
  handleLeaveRoom(client: Socket, room: string): void {
    // Remove the client from the room
    this.rooms[room] = this.rooms[room].filter((id) => id !== client.id);

    // Notify the room about the client leaving
    client.to(room).emit('participantLeft', client.id);

    // If the room is empty, delete it
    if (this.rooms[room].length === 0) {
      delete this.rooms[room];
    }

    client.leave(room);
  }

  // Broadcast message to a room
  @SubscribeMessage('sendMessage')
  handleSendMessage(client: Socket, { room, encryptedMessages }: { room: string, encryptedMessages: Record<string, string> }): void {
    // encryptedMessages is an object where the key is the recipient's socket ID and the value is the encrypted message
    if (this.rooms[room]) {
      // Send the encrypted message to each recipient in the room
      this.rooms[room].forEach((recipientId) => {
        const encryptedMessage = encryptedMessages[recipientId];
        if (encryptedMessage) {
          this.server.to(recipientId).emit('receiveMessage', { from: client.id, message: encryptedMessage });
        }
      });
    }
  }
}

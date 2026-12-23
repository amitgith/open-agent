import { MessageModel } from '../models/message.model.js';

/** Provides persistence for a chat's messages. */
export class MessageDAO {
  /** Creates a user or assistant message. */
  async create(input: {
    chatId: string;
    userId: string;
    role: 'user' | 'assistant';
    content: string;
    toolsUsed?: string[];
  }) {
    return MessageModel.create(input);
  }

  /** Lists all messages in chronological order. */
  async listByChat(chatId: string) {
    return MessageModel.find({ chatId }).sort({ createdAt: 1 }).exec();
  }

  /** Loads the newest history window and returns it in chronological order. */
  async findRecentForChat(chatId: string, limit: number) {
    const messages = await MessageModel.find({ chatId }).sort({ createdAt: -1 }).limit(limit).exec();
    return messages.reverse();
  }
  /** Deletes every message owned by the user. Safe to call again on retry. */
  async deleteAllByUser(userId: string): Promise<void> {
    await MessageModel.deleteMany({ userId }).exec();
  }
}

/** Shared message persistence adapter. */
export const messageDAO = new MessageDAO();

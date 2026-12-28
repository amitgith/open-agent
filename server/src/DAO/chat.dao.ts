import type { ClientSession } from 'mongoose';
import { DEFAULT_RESPONSE_STYLE, type ResponseStyle } from '../agent/responseStyles.js';
import { ChatModel } from '../models/chat.model.js';

/** Provides chat persistence scoped to its owner. */
export class ChatDAO {
  /** Creates an untitled chat for its owner. */
  async create(
    userId: string,
    disabledTools: readonly string[] = [],
    style: ResponseStyle = DEFAULT_RESPONSE_STYLE,
    session?: ClientSession,
  ) {
    const chat = new ChatModel({ userId, disabledTools: [...disabledTools], style });
    return session ? chat.save({ session }) : chat.save();
  }

  /** Lists a user's pinned chats first, followed by recently active chats. */
  async listByUser(userId: string) {
    return ChatModel.find({ userId }).sort({ pinnedAt: -1, updatedAt: -1, _id: -1 }).limit(50).exec();
  }
  /** Pins or unpins a chat only when it belongs to the supplied user. */
  async updatePinForUser(chatId: string, userId: string, pinned: boolean, session?: ClientSession) {
    return ChatModel.findOneAndUpdate(
      { _id: chatId, userId },
      { $set: { pinnedAt: pinned ? new Date() : null } },
      { new: true, runValidators: true, timestamps: false, ...(session ? { session } : {}) },
    ).exec();
  }

  /** Finds a chat only when it belongs to the supplied user. */
  async findByIdForUser(chatId: string, userId: string, session?: ClientSession) {
    return ChatModel.findOne({ _id: chatId, userId }).session(session ?? null).exec();
  }

  /** Updates a chat title. */
  async updateTitle(chatId: string, title: string, session?: ClientSession) {
    return ChatModel.findByIdAndUpdate(
      chatId,
      { $set: { title } },
      { new: true, ...(session ? { session } : {}) },
    ).exec();
  }

  /** Updates a chat title only when it belongs to the supplied user. */
  async updateTitleForUser(chatId: string, userId: string, title: string, session?: ClientSession) {
    return ChatModel.findOneAndUpdate(
      { _id: chatId, userId },
      { $set: { title } },
      { new: true, runValidators: true, ...(session ? { session } : {}) },
    ).exec();
  }

  /** Updates tool settings only for the conversation's owner. */
  async updateToolsForUser(
    chatId: string,
    userId: string,
    disabledTools: readonly string[],
    session?: ClientSession,
  ) {
    return ChatModel.findOneAndUpdate(
      { _id: chatId, userId },
      { $set: { disabledTools: [...disabledTools] } },
      { new: true, runValidators: true, ...(session ? { session } : {}) },
    ).exec();
  }

  /** Updates the response style only for the conversation's owner, without counting it as chat activity. */
  async updateStyleForUser(
    chatId: string,
    userId: string,
    style: ResponseStyle,
    session?: ClientSession,
  ) {
    return ChatModel.findOneAndUpdate(
      { _id: chatId, userId },
      { $set: { style } },
      { new: true, runValidators: true, timestamps: false, ...(session ? { session } : {}) },
    ).exec();
  }

  /** Updates a chat title only when its current title matches the expected value. */
  async updateTitleIfCurrent(
    chatId: string,
    currentTitle: string,
    newTitle: string,
    session?: ClientSession,
  ) {
    return ChatModel.findOneAndUpdate(
      { _id: chatId, title: currentTitle },
      { $set: { title: newTitle } },
      { new: true, runValidators: true, ...(session ? { session } : {}) },
    ).exec();
  }

  /** Updates the chat's most-recent activity timestamp. */
  async touch(chatId: string, session?: ClientSession): Promise<void> {
    await ChatModel.updateOne({ _id: chatId }, { $set: { updatedAt: new Date() } })
      .session(session ?? null)
      .exec();
  }
  /** Deletes every chat owned by the user. Safe to call again on retry. */
  async deleteAllByUser(userId: string): Promise<void> {
    await ChatModel.deleteMany({ userId }).exec();
  }

  /** Deletes a chat by its identifier. */
  async deleteById(chatId: string): Promise<void> {
    await ChatModel.deleteOne({ _id: chatId }).exec();
  }

  /** Lists a bounded batch of a user's chats in creation order using an _id. */
  async listBatchByUser(userId: string, limit: number, afterId?: string) {
    const filter = afterId ? { userId, _id: { $gt: afterId } } : { userId };
    return ChatModel.find(filter).sort({ _id: 1 }).limit(limit).exec();
  }
}

/** Shared chat persistence adapter. */
export const chatDAO = new ChatDAO();

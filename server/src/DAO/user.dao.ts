import { UserModel } from '../models/user.model.js';
import type { User } from '../types/user.js';

interface FindOptions {
  includePassword?: boolean;
  includeRefreshToken?: boolean;
  includeGoogleId?: boolean;
}

/** Provides the only database access for user records. */
export class UserDAO {
  /** Finds an account by normalized email and optionally selects private hashes. */
  async findByEmail(email: string, options: FindOptions = {}): Promise<User | null> {
    let query = UserModel.findOne({ email });
    if (options.includePassword) query = query.select('+passwordHash');
    if (options.includeRefreshToken) query = query.select('+refreshTokenHash');
    if (options.includeGoogleId) query = query.select('+googleId');
    return query.exec() as Promise<User | null>;
  }

  /** Finds an account by its database identifier and optionally selects private hashes. */
  async findById(id: string, options: FindOptions = {}): Promise<User | null> {
    let query = UserModel.findById(id);
    if (options.includePassword) query = query.select('+passwordHash');
    if (options.includeRefreshToken) query = query.select('+refreshTokenHash');
    if (options.includeGoogleId) query = query.select('+googleId');
    return query.exec() as Promise<User | null>;
  }

  /** Creates an account with the supplied password hash. */
  async create(input: { name: string; email: string; passwordHash: string }): Promise<User> {
    return (await UserModel.create(input)) as User;
  }

  /** Finds an account linked to a verified Google subject. */
  async findByGoogleId(googleId: string): Promise<User | null> {
    return UserModel.findOne({ googleId }).select('+googleId').exec() as Promise<User | null>;
  }

  /** Creates an account authenticated by Google without a local password. */
  async createWithGoogle(input: { name: string; email: string; googleId: string }): Promise<User> {
    return (await UserModel.create(input)) as User;
  }

  /** Links a Google subject to an account only if it has no existing link. */
  async linkGoogleId(email: string, googleId: string): Promise<User | null> {
    return UserModel.findOneAndUpdate(
      { email, googleId: { $exists: false } },
      { $set: { googleId } },
      { new: true },
    )
      .select('+googleId')
      .exec() as Promise<User | null>;
  }

  /** Replaces the persisted refresh-token hash. */
  async updateRefreshToken(id: string, hash: string): Promise<boolean> {
    const result = await UserModel.updateOne(
      { _id: id, deletingAt: { $exists: false } },
      { $set: { refreshTokenHash: hash } },
      { strict: false },
    ).exec();
    return result.matchedCount > 0;
  }

  /** Invalidates an account's persisted refresh token. */
  async clearRefreshToken(id: string): Promise<void> {
    await UserModel.updateOne({ _id: id }, { $set: { refreshTokenHash: null } }).exec();
  }

  /** Reads only what is needed to decide whether an account may authenticate. */
  async findAuthState(id: string): Promise<{ deletingAt?: Date } | null> {
    return UserModel.findById(id).select('deletingAt').lean<{ deletingAt?: Date }>().exec();
  }

  /** Reserves an active account write so deletion cannot race a request already in progress. */
  async beginWrite(id: string): Promise<boolean> {
    const result = await UserModel.updateOne(
      { _id: id, deletingAt: { $exists: false } },
      { $inc: { activeWrites: 1 } },
      { strict: false },
    ).exec();
    return result.matchedCount > 0;
  }

  /** Releases a write reservation after the response completes. */
  async endWrite(id: string): Promise<void> {
    await UserModel.updateOne(
      { _id: id, activeWrites: { $gt: 0 } },
      { $inc: { activeWrites: -1 } },
      { strict: false },
    ).exec();
  }

  /** Flags an account as deleting only when no authenticated writes are in flight. */
  async markDeleting(id: string): Promise<'marked' | 'already-deleting' | 'busy' | 'missing'> {
    const result = await UserModel.updateOne(
      {
        _id: id,
        deletingAt: { $exists: false },
        activeWrites: { $in: [0, null] },
      },
      { $set: { deletingAt: new Date() } },
      { strict: false },
    ).exec();
    if (result.matchedCount) return 'marked';

    const state = await UserModel.findById(id).select('deletingAt').lean<{ deletingAt?: Date }>().exec();
    if (!state) return 'missing';
    return state.deletingAt ? 'already-deleting' : 'busy';
  }

  /** Removes the account record. Safe to call again on retry. */
  async deleteById(id: string): Promise<void> {
    await UserModel.deleteOne({ _id: id }).exec();
  }
}

/** Shared user persistence adapter. */
export const userDAO = new UserDAO();

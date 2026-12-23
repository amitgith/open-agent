import { Schema, model } from 'mongoose';
import type { InferSchemaType } from 'mongoose';

interface UserFields {
  name: string;
  email: string;
  passwordHash?: string;
  refreshTokenHash: string | null;
  googleId?: string;
  deletingAt?: Date;
  activeWrites: number;
}

export const userSchema = new Schema<UserFields>(
  {
    name: { type: String, required: true, minlength: 1, maxlength: 60, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
    passwordHash: { type: String, select: false },
    refreshTokenHash: { type: String, default: null, select: false },
    googleId: { type: String, unique: true, sparse: true, select: false },
    deletingAt: { type: Date, default: undefined },
    activeWrites: { type: Number, default: 0 },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, record) => {
        const {
          _id,
          __v,
          passwordHash,
          refreshTokenHash,
          googleId,
          deletingAt,
          activeWrites,
          ...publicRecord
        } = record;
        void __v;
        void passwordHash;
        void refreshTokenHash;
        void googleId;
        void deletingAt;
        void activeWrites;
        return { ...publicRecord, id: _id.toString() };
      },
    },
  },
);

/** Mongoose model for accounts and hashed authentication secrets. */
export const UserModel = model('User', userSchema);

export type UserRecord = InferSchemaType<typeof userSchema>;

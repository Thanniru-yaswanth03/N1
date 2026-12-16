import mongoose, { Schema } from 'mongoose';

export interface IRevokedToken {
  tokenKey: string;
  expiresAt: Date;
}

const RevokedTokenSchema = new Schema<IRevokedToken>(
  {
    tokenKey: { type: String, required: true, unique: true, index: true },
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
  },
  {
    versionKey: false,
  }
);

export const RevokedToken =
  (mongoose.models['RevokedToken'] as mongoose.Model<IRevokedToken> | undefined) ||
  mongoose.model<IRevokedToken>('RevokedToken', RevokedTokenSchema);

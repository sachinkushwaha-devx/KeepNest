import mongoose, { Schema, Document, Model } from "mongoose";
import { UserEntity } from "@monorepo/shared-types";

export type UserDocument = UserEntity & Document;

export type UserModel = Model<UserDocument> & {
  findByEmail(email: string): Promise<UserDocument | null>;
};

const userSchema = new Schema({
  name: {
    type: String,
    required: [true, "Name is required"],
    trim: true,
    maxlength: 100,
  },
  email: {
    type: String,
    required: [true, "Email is required"],
    lowercase: true,
    trim: true,
    match: [/^\S+@\S+\.\S+$/, "Invalid email address"],
  },
  passwordHash: {
    type: String,
    required: [true, "Password hash is required"],
    minlength: 1,
  },
  avatar: {
    type: String,
    trim: true,
    match: [/^https?:\/\/.+/, "Avatar must be a valid URL"],
    default: undefined,
  },
}, {
  timestamps: true,
  toJSON: {
    transform: (_doc, ret) => {
      const { passwordHash: _passwordHash, ...rest } = ret;
      void _passwordHash;
      return rest;
    },
  },
});

// Index for unique normalized email
userSchema.index({ email: 1 }, { unique: true });

// Static method to find user by email (case-insensitive)
userSchema.statics.findByEmail = async function (email: string): Promise<UserDocument | null> {
  return this.findOne({ email: email.toLowerCase().trim() }).exec() as Promise<UserDocument | null>;
};

export const User = mongoose.model<UserDocument, UserModel>("User", userSchema);
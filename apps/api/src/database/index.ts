export { connectDatabase, disconnectDatabase, getMongoose, isDatabaseConnected } from "./connection";
export { User } from "./models/User";
export { Collection } from "./models/Collection";
export { SavedItem } from "./models/SavedItem";
export { Integration } from "./models/Integration";
export { SyncEvent } from "./models/SyncEvent";
export { Session } from "./models/Session";
export { RefreshTokenRecovery } from "./models/RefreshTokenRecovery";

export type { UserDocument, UserModel } from "./models/User";
export type { CollectionDocument, CollectionModel } from "./models/Collection";
export type { SavedItemDocument, SavedItemModel } from "./models/SavedItem";
export type { IntegrationDocument, IntegrationModel } from "./models/Integration";
export type { SyncEventDocument, SyncEventModel } from "./models/SyncEvent";
export type { SessionDocument, SessionModel } from "./models/Session";
export type { RefreshTokenRecoveryDocument, RefreshTokenRecoveryModel } from "./models/RefreshTokenRecovery";
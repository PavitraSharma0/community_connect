import mongoose from 'mongoose';
const userSchema = new mongoose.Schema({
 email: { type: String, unique: true, required: true }, passwordHash: String,
 profile: { type: mongoose.Schema.Types.Mixed, default: null },
 applications: { type: [mongoose.Schema.Types.Mixed], default: [] },
 logs: { type: [mongoose.Schema.Types.Mixed], default: [] },
 views: { type: mongoose.Schema.Types.Mixed, default: {} }
}, { timestamps: true });
export const User = mongoose.model('User', userSchema);
export const Session = mongoose.model('Session', new mongoose.Schema({
 tokenHash: { type: String, unique: true }, userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
 expiresAt: { type: Date, expires: 0 }
}));
export const Campaign = mongoose.model('Campaign', new mongoose.Schema({
 _id: String, data: mongoose.Schema.Types.Mixed, remaining: Number, registrations: { type: Number, default: 0 }
}));

export const AuthLimit = mongoose.model('AuthLimit', new mongoose.Schema({
 _id: String, hits: { type: Number, default: 0 }, expiresAt: { type: Date, expires: 0 }
}));

const mongoose = require('mongoose');
const Doubt = require('../models/Doubt');
const DoubtReply = require('../models/DoubtReply');
const DoubtAuditLog = require('../models/DoubtAuditLog');
const DoubtSetting = require('../models/DoubtSetting');
const cloudinaryService = require('../services/cloudinaryService');
const { containsContactInfo } = require('../utils/contactInfoFilter');
const User = require('../models/User');
const { uploadToCloudinary, getResourceType } = require('../middleware/upload');
const { sendBulkNotifications } = require('../services/notificationService');

const VALID_ATTACHMENT_MIMES = {
	image: ['image/jpeg', 'image/png'],
	pdf: ['application/pdf'],
	audio: ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/webm', 'audio/mp4', 'audio/aac', 'audio/ogg'],
	video: ['video/mp4', 'video/quicktime', 'video/webm'],
};

const STATUS = {
	OPEN: 'open',
	TEACHER_RESPONDED: 'teacher_responded',
	WAITING_FOR_STUDENT: 'waiting_for_student',
	RESOLVED: 'resolved',
	CLOSED: 'closed',
};

const PRIORITIES = ['low', 'medium', 'high'];

const trimSafe = (v) => (typeof v === 'string' ? v.trim() : '');

const toObjectId = (id) => {
	if (!id) return null;
	try {
		return new mongoose.Types.ObjectId(id);
	} catch {
		return null;
	}
};

const createAuditLog = async ({ doubtId, actor, action, metadata = {} }) => {
	try {
		await DoubtAuditLog.create({
			doubtId,
			actorId: actor._id,
			actorRole: actor.role,
			action,
			metadata,
		});
	} catch {
		// Audit logging should not block request lifecycle.
	}
};

const parseTags = (tags) => {
	if (Array.isArray(tags)) return tags.map((t) => trimSafe(t)).filter(Boolean).slice(0, 12);
	if (typeof tags === 'string') return tags.split(',').map((t) => trimSafe(t)).filter(Boolean).slice(0, 12);
	return [];
};

const parseTeacherIds = (assignedTeachers) => {
	const source = Array.isArray(assignedTeachers)
		? assignedTeachers
		: typeof assignedTeachers === 'string'
			? assignedTeachers.split(',')
			: [];
	const out = [];
	source.forEach((id) => {
		const oid = toObjectId(trimSafe(id));
		if (oid) out.push(oid);
	});
	return [...new Set(out.map((v) => String(v)))].map((v) => new mongoose.Types.ObjectId(v));
};

const canAccessDoubt = (doubt, user) => {
	if (!doubt) return false;
	if (user.role === 'admin') return true;

	const userIdStr = String(user._id);
	const studentIdStr = doubt.studentId && doubt.studentId._id ? String(doubt.studentId._id) : String(doubt.studentId);

	if (user.role === 'student') {
		return studentIdStr === userIdStr;
	}

	if (user.role === 'teacher') {
		const assignedTeachers = (doubt.assignedTeachers || []).map((t) => (t && t._id ? String(t._id) : String(t)));
		const participants = (doubt.participants || []).map((p) => (p && p._id ? String(p._id) : String(p)));
		return (
			assignedTeachers.includes(userIdStr) ||
			participants.includes(userIdStr) ||
			studentIdStr === userIdStr
		);
	}

	return false;
};

const buildDoubtQuery = (user, query = {}) => {
	const mongoQuery = { isDeleted: false };

	if (user.role === 'student') {
		// Students can ONLY see their own doubts
		mongoQuery.studentId = user._id;
	} else if (user.role === 'teacher') {
		// Teachers can ONLY see doubts assigned to them, created by them, or where they participate
		mongoQuery.$or = [
			{ assignedTeachers: user._id },
			{ participants: user._id },
			{ studentId: user._id },
		];
	} else if (user.role === 'admin') {
		// Admin can review all or filter by student / teacher
		if (query.studentId) {
			const sid = toObjectId(query.studentId);
			if (sid) mongoQuery.studentId = sid;
		}
		if (query.teacherId) {
			const tid = toObjectId(query.teacherId);
			if (tid) mongoQuery.assignedTeachers = tid;
		}
	}

	if (query.status) {
		mongoQuery.status = query.status;
	}

	if (query.unanswered === 'true') {
		mongoQuery.status = STATUS.OPEN;
	}

	if (query.keyword) {
		const kw = trimSafe(query.keyword);
		const kwFilter = [
			{ title: { $regex: kw, $options: 'i' } },
			{ description: { $regex: kw, $options: 'i' } },
		];
		if (mongoQuery.$or) {
			mongoQuery.$and = [{ $or: mongoQuery.$or }, { $or: kwFilter }];
			delete mongoQuery.$or;
		} else {
			mongoQuery.$or = kwFilter;
		}
	}

	if (query.fromDate || query.toDate) {
		mongoQuery.createdAt = {};
		if (query.fromDate) mongoQuery.createdAt.$gte = new Date(query.fromDate);
		if (query.toDate) {
			const end = new Date(query.toDate);
			end.setHours(23, 59, 59, 999);
			mongoQuery.createdAt.$lte = end;
		}
	}

	return mongoQuery;
};

const emitNotificationAndSocket = async ({ req, recipients, title, message, type, data }) => {
	if (!Array.isArray(recipients) || !recipients.length) return;

	const uniqueRecipients = [...new Set(recipients.map((id) => String(id)).filter(Boolean))];
	if (!uniqueRecipients.length) return;

	const io = req.app.get('io');
	const doubtId = data?.doubtId ? String(data.doubtId) : undefined;

	// Mongo + Socket.io + Expo push (same path as announcements/leave)
	await sendBulkNotifications({
		recipientIds: uniqueRecipients,
		senderId: req.user._id,
		type,
		title,
		message,
		link: doubtId ? 'DoubtDetail' : data?.route || 'DoubtCenter',
		data: {
			...data,
			doubtId,
			route: data?.route || (doubtId ? 'DoubtDetail' : 'DoubtCenter'),
			type,
		},
		referenceId: doubtId || undefined,
		referenceType: doubtId ? 'Doubt' : undefined,
		io,
	});
};

const getTeacherSearch = async (req, res) => {
	try {
		const q = trimSafe(req.query.q || '');
		const query = { role: 'teacher', isActive: true, isApproved: true };
		if (q) {
			query.$or = [
				{ name: { $regex: q, $options: 'i' } },
				{ displayName: { $regex: q, $options: 'i' } },
				{ subjects: { $regex: q, $options: 'i' } },
			];
		}

		const teachers = await User.find(query)
			.select('_id name displayName profilePic subjects qualification')
			.sort({ name: 1 })
			.limit(30);

		res.json({ success: true, teachers });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
};

const uploadDoubtAttachment = async (req, res) => {
	try {
		if (!req.file || !req.file.buffer) {
			return res.status(400).json({ success: false, message: 'Attachment file is required.' });
		}

		const { mimetype, originalname, size, buffer } = req.file;

		const isImage = VALID_ATTACHMENT_MIMES.image.includes(mimetype);
		const isPdf = VALID_ATTACHMENT_MIMES.pdf.includes(mimetype);
		const isAudio = VALID_ATTACHMENT_MIMES.audio.includes(mimetype);
		const isVideo = VALID_ATTACHMENT_MIMES.video.includes(mimetype);

		if (!isImage && !isPdf && !isAudio && !isVideo) {
			return res.status(400).json({ success: false, message: 'Only JPG, PNG, PDF, audio, and video files are allowed.' });
		}

		const attachmentType = isImage ? 'image' : isPdf ? 'pdf' : isAudio ? 'audio' : 'video';
		const resourceType = isVideo ? 'video' : isImage ? 'image' : 'raw';

		const uploaded = await uploadToCloudinary(buffer, {
			folder: 'doubts/attachments',
			resource_type: resourceType,
			use_filename: true,
			filename_override: originalname,
			unique_filename: true,
		});

		res.status(201).json({
			success: true,
			attachment: {
				url: uploaded.secure_url,
				publicId: uploaded.public_id,
				storageType: 'cloudinary',
				resourceType: getResourceType(mimetype),
				attachmentType,
				mimeType: mimetype,
				originalFilename: originalname,
				fileSize: size || uploaded.bytes || 0,
			},
		});
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
};

const createDoubt = async (req, res) => {
	try {
		const userRole = req.user.role;

		// Both students and teachers can create doubts
		if (userRole !== 'student' && userRole !== 'teacher') {
			return res.status(403).json({ success: false, message: 'Only students and teachers can create doubts.' });
		}

		const title = trimSafe(req.body.title);
const description = trimSafe(req.body.description);
const attachments = Array.isArray(req.body.attachments) ? req.body.attachments : [];

if (!title || !description) {
  return res.status(400).json({ success: false, message: 'Title and description are required.' });
}

const titleCheck = containsContactInfo(title);
const descCheck = containsContactInfo(description);
if (titleCheck.blocked || descCheck.blocked) {
  return res.status(400).json({
    success: false,
    code: 'CONTACT_INFO_BLOCKED',
    message: 'Sharing phone numbers or email addresses is not allowed in doubts.',
  });
}

		let studentId;
		let assignedTeachers = [];
		let participants = [];

		if (userRole === 'student') {
			// Student-initiated doubt (existing logic — unchanged)
			const parsedTeacherIds = parseTeacherIds(req.body.assignedTeachers);
			const validTeachers = parsedTeacherIds.length
				? await User.find({ _id: { $in: parsedTeacherIds }, role: 'teacher', isActive: true }).select('_id')
				: [];
			assignedTeachers = validTeachers.map((t) => t._id);
			studentId = req.user._id;
			participants = [req.user._id, ...assignedTeachers];
		} else {
			// Teacher-initiated doubt
			const targetStudentId = toObjectId(req.body.targetStudentId);

			if (!targetStudentId) {
				return res.status(400).json({ success: false, message: 'targetStudentId is required for teacher-initiated doubts.' });
			}

			// Validate target student exists, is a student, and is active
			const targetStudent = await User.findOne({
				_id: targetStudentId,
				role: 'student',
				isActive: true,
			}).select('_id');

			if (!targetStudent) {
				return res.status(404).json({ success: false, message: 'Target student not found or inactive.' });
			}

			studentId = targetStudent._id;
			assignedTeachers = [req.user._id]; // Creating teacher is assigned
			participants = [req.user._id, studentId];
		}

		const doubt = await Doubt.create({
			title,
			description,
			studentId,
			assignedTeachers,
			attachments,
			participants,
			status: STATUS.OPEN,
			lastActivityAt: new Date(),
		});

		await createAuditLog({
			doubtId: doubt._id,
			actor: req.user,
			action: 'doubt_created',
			metadata: { assignedTeachers: assignedTeachers.length, initiatedBy: userRole },
		});

		if (userRole === 'student' && assignedTeachers.length) {
			// Notify assigned teachers
			await emitNotificationAndSocket({
				req,
				recipients: assignedTeachers,
				type: 'doubt_assigned',
				title: 'New Doubt Assigned',
				message: `${req.user.displayName || req.user.name} tagged you in a doubt: ${title}`,
				data: { doubtId: doubt._id, route: 'DoubtDetail' },
			});
		} else if (userRole === 'teacher') {
			// Notify the target student about the teacher-initiated conversation
			await emitNotificationAndSocket({
				req,
				recipients: [studentId],
				type: 'doubt_assigned',
				title: 'New Message from Teacher',
				message: `${req.user.displayName || req.user.name} started a conversation with you: ${title}`,
				data: { doubtId: doubt._id, route: 'DoubtDetail' },
			});
		}

		const io = req.app.get('io');
		if (io) {
			io.to('admin_room').emit('doubt:created', { doubtId: doubt._id, priority: doubt.priority });
		}

		res.status(201).json({ success: true, doubt });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
};

const listDoubts = async (req, res) => {
	try {
		const limit = Math.min(parseInt(req.query.limit, 10) || 20, 100);
		const page = Math.max(parseInt(req.query.page, 10) || 1, 1);
		const skip = (page - 1) * limit;

		const query = buildDoubtQuery(req.user, req.query);

		const [items, total] = await Promise.all([
			Doubt.find(query)
				.populate('studentId', 'name displayName profilePic role grade board')
				.populate('assignedTeachers', 'name displayName profilePic role subjects')
				.sort({ lastActivityAt: -1, createdAt: -1 })
				.skip(skip)
				.limit(limit)
				.lean(),
			Doubt.countDocuments(query),
		]);

		const doubtIds = items.map((d) => d._id);
		const unreadCounts = await DoubtReply.aggregate([
			{
				$match: {
					doubtId: { $in: doubtIds },
					isDeleted: false,
					senderId: { $ne: req.user._id },
					'readBy.userId': { $ne: req.user._id },
				},
			},
			{ $group: { _id: '$doubtId', count: { $sum: 1 } } },
		]);

		const unreadMap = unreadCounts.reduce((acc, curr) => {
			acc[curr._id.toString()] = curr.count;
			return acc;
		}, {});

		const doubtsWithUnread = items.map((d) => ({
			...d,
			unreadRepliesCount: unreadMap[d._id.toString()] || 0,
		}));

		res.json({
			success: true,
			doubts: doubtsWithUnread,
			pagination: {
				total,
				page,
				limit,
				pages: Math.ceil(total / limit),
			},
		});
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
};

const getDoubtDetail = async (req, res) => {
	try {
		const doubt = await Doubt.findById(req.params.id)
			.populate('studentId', 'name displayName profilePic role grade board')
			.populate('assignedTeachers', 'name displayName profilePic role subjects');

		if (!doubt || doubt.isDeleted) {
			return res.status(404).json({ success: false, message: 'Doubt not found.' });
		}

		if (!canAccessDoubt(doubt, req.user)) {
			return res.status(403).json({ success: false, message: 'Access denied.' });
		}

		const replies = await DoubtReply.find({ doubtId: doubt._id, isDeleted: false })
			.populate('senderId', 'name displayName profilePic role')
			.sort({ createdAt: 1 })
			.lean();

		await DoubtReply.updateMany(
			{
				doubtId: doubt._id,
				senderId: { $ne: req.user._id },
				'readBy.userId': { $ne: req.user._id },
			},
			{
				$push: {
					readBy: {
						userId: req.user._id,
						readAt: new Date(),
					},
				},
			}
		);

		res.json({ success: true, doubt, replies });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
};

const addReply = async (req, res) => {
	try {
		const doubt = await Doubt.findById(req.params.id);
		if (!doubt || doubt.isDeleted) {
			return res.status(404).json({ success: false, message: 'Doubt not found.' });
		}

		if (!canAccessDoubt(doubt, req.user)) {
			return res.status(403).json({ success: false, message: 'Access denied.' });
		}

		const message = trimSafe(req.body.message);
const attachments = Array.isArray(req.body.attachments) ? req.body.attachments : [];
const parentReplyId = toObjectId(req.body.parentReplyId);

if (!message && !attachments.length) {
  return res.status(400).json({ success: false, message: 'Reply needs text or attachment.' });
}

const messageCheck = containsContactInfo(message);
if (messageCheck.blocked) {
  return res.status(400).json({
    success: false,
    code: 'CONTACT_INFO_BLOCKED',
    message: 'Sharing phone numbers or email addresses is not allowed in chat.',
  });
}

		const reply = await DoubtReply.create({
			doubtId: doubt._id,
			senderId: req.user._id,
			senderRole: req.user.role,
			message,
			attachments,
			parentReplyId,
			readBy: [{ userId: req.user._id, readAt: new Date() }],
		});

		const nextStatus = req.user.role === 'teacher' ? STATUS.TEACHER_RESPONDED : STATUS.WAITING_FOR_STUDENT;
		const update = {
			status: nextStatus,
			lastActivityAt: new Date(),
			$addToSet: { participants: req.user._id },
		};

		if (!doubt.firstResponseAt && req.user.role === 'teacher') {
			update.firstResponseAt = new Date();
		}

		await Doubt.findByIdAndUpdate(doubt._id, update);

		await createAuditLog({
			doubtId: doubt._id,
			actor: req.user,
			action: 'reply_added',
			metadata: { hasAttachments: attachments.length > 0 },
		});

		const studentIdStr = doubt.studentId && doubt.studentId._id ? String(doubt.studentId._id) : String(doubt.studentId);
		const assignedTeacherIds = (doubt.assignedTeachers || []).map((t) => t && t._id ? String(t._id) : String(t));
		const recipients = [studentIdStr, ...assignedTeacherIds]
			.filter((id) => id && id !== String(req.user._id));

		await emitNotificationAndSocket({
			req,
			recipients,
			type: 'doubt_reply',
			title: req.user.role === 'student' ? 'Student Follow-up on Doubt' : 'New Doubt Reply',
			message:
				req.user.role === 'student'
					? `${req.user.displayName || req.user.name} asked a follow-up on: ${doubt.title}`
					: `${req.user.displayName || req.user.name} replied on: ${doubt.title}`,
			data: { doubtId: doubt._id, route: 'DoubtDetail' },
		});

		const io = req.app.get('io');
		if (io) {
			const populatedReply = await DoubtReply.findById(reply._id).populate('senderId', 'name displayName profilePic role');
			const payload = { doubtId: doubt._id, reply: populatedReply };
			io.to(`doubt:${doubt._id}`).emit('doubt:reply', payload);
			// Also notify recipients' personal rooms so list unread badges update live
			recipients.forEach((id) => {
				io.to(`user:${id}`).emit('doubt:reply', payload);
			});
		}

		res.status(201).json({ success: true, reply });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
};

const updateDoubtStatus = async (req, res) => {
	try {
		const doubt = await Doubt.findById(req.params.id);
		if (!doubt || doubt.isDeleted) {
			return res.status(404).json({ success: false, message: 'Doubt not found.' });
		}

		if (!canAccessDoubt(doubt, req.user)) {
			return res.status(403).json({ success: false, message: 'Access denied.' });
		}

		const nextStatus = trimSafe(req.body.status).toLowerCase();
		if (!Object.values(STATUS).includes(nextStatus)) {
			return res.status(400).json({ success: false, message: 'Invalid status value.' });
		}

		if (req.user.role === 'student' && nextStatus !== STATUS.RESOLVED) {
			return res.status(403).json({ success: false, message: 'Students can only mark resolved.' });
		}

		if (req.user.role === 'teacher' && nextStatus === STATUS.RESOLVED) {
			return res.status(403).json({ success: false, message: 'Teachers cannot mark as resolved.' });
		}

		const patch = { status: nextStatus, lastActivityAt: new Date() };
		if (nextStatus === STATUS.RESOLVED) patch.resolvedAt = new Date();
		if (nextStatus === STATUS.CLOSED) patch.closedAt = new Date();

		await Doubt.findByIdAndUpdate(doubt._id, patch);

		await createAuditLog({
			doubtId: doubt._id,
			actor: req.user,
			action: nextStatus === STATUS.RESOLVED ? 'doubt_resolved' : nextStatus === STATUS.CLOSED ? 'doubt_closed' : 'status_changed',
			metadata: { from: doubt.status, to: nextStatus },
		});

		const recipients = [String(doubt.studentId), ...(doubt.assignedTeachers || []).map((t) => String(t))]
			.filter((id) => id !== String(req.user._id));

		await emitNotificationAndSocket({
			req,
			recipients,
			type: 'doubt_status',
			title: 'Doubt Status Updated',
			message: `${doubt.title} is now ${nextStatus.replace(/_/g, ' ')}`,
			data: { doubtId: doubt._id, status: nextStatus, route: 'DoubtDetail' },
		});

		const io = req.app.get('io');
		if (io) {
			io.to(`doubt:${doubt._id}`).emit('doubt:status', { doubtId: doubt._id, status: nextStatus });
		}

		res.json({ success: true, status: nextStatus });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
};

const reassignTeachers = async (req, res) => {
	try {
		if (req.user.role !== 'admin') {
			return res.status(403).json({ success: false, message: 'Only admin can reassign teachers.' });
		}

		const doubt = await Doubt.findById(req.params.id);
		if (!doubt || doubt.isDeleted) {
			return res.status(404).json({ success: false, message: 'Doubt not found.' });
		}

		const nextTeachers = parseTeacherIds(req.body.assignedTeachers);
		const validTeachers = await User.find({ _id: { $in: nextTeachers }, role: 'teacher', isActive: true }).select('_id');
		const teacherIds = validTeachers.map((t) => t._id);

		await Doubt.findByIdAndUpdate(doubt._id, {
			assignedTeachers: teacherIds,
			$addToSet: { participants: { $each: teacherIds } },
			lastActivityAt: new Date(),
		});

		await createAuditLog({
			doubtId: doubt._id,
			actor: req.user,
			action: 'teacher_reassigned',
			metadata: { assignedTeachers: teacherIds },
		});

		await emitNotificationAndSocket({
			req,
			recipients: teacherIds,
			type: 'doubt_assigned',
			title: 'Doubt Reassigned',
			message: `Admin assigned you: ${doubt.title}`,
			data: { doubtId: doubt._id, route: 'DoubtDetail' },
		});

		res.json({ success: true, assignedTeachers: teacherIds });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
};

const deleteAbusiveContent = async (req, res) => {
	try {
		if (req.user.role !== 'admin') {
			return res.status(403).json({ success: false, message: 'Only admin can delete abuse content.' });
		}

		const { type } = req.body;
		const reason = trimSafe(req.body.reason) || 'abuse';

		if (type === 'doubt') {
			await Doubt.findByIdAndUpdate(req.params.id, {
				isDeleted: true,
				deletedBy: req.user._id,
				deletedReason: reason,
			});
			await createAuditLog({ doubtId: req.params.id, actor: req.user, action: 'content_deleted', metadata: { type: 'doubt', reason } });
			return res.json({ success: true });
		}

		if (type === 'reply') {
			const replyId = req.body.replyId || req.params.replyId;
			await DoubtReply.findByIdAndUpdate(replyId, {
				isDeleted: true,
				deletedBy: req.user._id,
				deletedReason: reason,
			});
			await createAuditLog({ doubtId: req.params.id, actor: req.user, action: 'content_deleted', metadata: { type: 'reply', replyId, reason } });
			return res.json({ success: true });
		}

		return res.status(400).json({ success: false, message: 'type should be doubt or reply.' });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
};

const getDashboardMetrics = async (req, res) => {
	try {
		const now = new Date();
		const base = { isDeleted: false };

		if (req.user.role === 'student') {
			const [total, resolved, pending] = await Promise.all([
				Doubt.countDocuments({ ...base, studentId: req.user._id }),
				Doubt.countDocuments({ ...base, studentId: req.user._id, status: STATUS.RESOLVED }),
				Doubt.countDocuments({ ...base, studentId: req.user._id, status: { $in: [STATUS.OPEN, STATUS.TEACHER_RESPONDED, STATUS.WAITING_FOR_STUDENT] } }),
			]);
			return res.json({ success: true, metrics: { totalDoubts: total, resolvedDoubts: resolved, pendingDoubts: pending } });
		}

		if (req.user.role === 'teacher') {
			const teacherQuery = {
				...base,
				$or: [
					{ assignedTeachers: req.user._id },
					{ participants: req.user._id },
					{ studentId: req.user._id },
				],
			};
			const [assigned, pending, responded, aggregates] = await Promise.all([
				Doubt.countDocuments(teacherQuery),
				Doubt.countDocuments({ ...teacherQuery, status: { $in: [STATUS.OPEN, STATUS.WAITING_FOR_STUDENT] } }),
				Doubt.countDocuments({ ...teacherQuery, status: { $in: [STATUS.TEACHER_RESPONDED, STATUS.RESOLVED, STATUS.CLOSED] } }),
				Doubt.aggregate([
					{ $match: { ...teacherQuery, firstResponseAt: { $exists: true } } },
					{
						$project: {
							responseMinutes: {
								$divide: [{ $subtract: ['$firstResponseAt', '$createdAt'] }, 1000 * 60],
							},
							resolutionMinutes: {
								$cond: [
									{ $ifNull: ['$resolvedAt', false] },
									{ $divide: [{ $subtract: ['$resolvedAt', '$createdAt'] }, 1000 * 60] },
									null,
								],
							},
						},
					},
					{
						$group: {
							_id: null,
							avgResponseMinutes: { $avg: '$responseMinutes' },
							avgResolutionMinutes: { $avg: '$resolutionMinutes' },
						},
					},
				]),
			]);

			const avgResponseMinutes = aggregates[0]?.avgResponseMinutes || 0;
			const avgResolutionMinutes = aggregates[0]?.avgResolutionMinutes || 0;
			const responseRate = assigned ? Math.round((responded / assigned) * 100) : 0;

			return res.json({
				success: true,
				metrics: {
					assignedDoubts: assigned,
					pendingDoubts: pending,
					responseRate,
					averageResponseTimeMinutes: Number(avgResponseMinutes.toFixed(1)),
					averageResolutionTimeMinutes: Number(avgResolutionMinutes.toFixed(1)),
				},
			});
		}

		const [total, open, resolved, closed, highPriority] = await Promise.all([
			Doubt.countDocuments(base),
			Doubt.countDocuments({ ...base, status: { $in: [STATUS.OPEN, STATUS.TEACHER_RESPONDED, STATUS.WAITING_FOR_STUDENT] } }),
			Doubt.countDocuments({ ...base, status: STATUS.RESOLVED }),
			Doubt.countDocuments({ ...base, status: STATUS.CLOSED }),
			Doubt.countDocuments({ ...base, priority: 'high' }),
		]);

		res.json({ success: true, metrics: { totalDoubts: total, openDoubts: open, resolvedDoubts: resolved, closedDoubts: closed, highPriorityDoubts: highPriority, generatedAt: now } });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
};

const getRetentionSettings = async (req, res) => {
	try {
		const settings = await DoubtSetting.findOne({ key: 'doubt_retention' }).lean();
		res.json({ success: true, retentionDays: settings?.retentionDays || 180 });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
};

const updateRetentionSettings = async (req, res) => {
	try {
		if (req.user.role !== 'admin') {
			return res.status(403).json({ success: false, message: 'Only admin can update retention.' });
		}

		const retentionDays = parseInt(req.body.retentionDays, 10);
		if (!Number.isFinite(retentionDays) || retentionDays < 30 || retentionDays > 3650) {
			return res.status(400).json({ success: false, message: 'retentionDays must be between 30 and 3650.' });
		}

		await DoubtSetting.findOneAndUpdate(
			{ key: 'doubt_retention' },
			{ retentionDays, updatedBy: req.user._id },
			{ upsert: true, new: true }
		);

		await createAuditLog({ doubtId: null, actor: req.user, action: 'retention_updated', metadata: { retentionDays } });

		res.json({ success: true, retentionDays });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
};

const exportDoubts = async (req, res) => {
	try {
		if (req.user.role !== 'admin') {
			return res.status(403).json({ success: false, message: 'Only admin can export reports.' });
		}

		const query = buildDoubtQuery(req.user, req.query);
		const doubts = await Doubt.find(query)
			.populate('studentId', 'name displayName')
			.populate('assignedTeachers', 'name displayName')
			.sort({ createdAt: -1 })
			.limit(2000)
			.lean();

		const format = trimSafe(req.query.format || 'json').toLowerCase();
		if (format === 'csv') {
			const header = ['id', 'title', 'status', 'student', 'teachers', 'createdAt', 'updatedAt'];
			const rows = doubts.map((d) => [
				d._id,
				JSON.stringify(d.title || ''),
				d.status,
				JSON.stringify(d.studentId?.displayName || d.studentId?.name || ''),
				JSON.stringify((d.assignedTeachers || []).map((t) => t.displayName || t.name).join('; ')),
				d.createdAt,
				d.updatedAt,
			].join(','));

			const csv = [header.join(','), ...rows].join('\n');
			res.setHeader('Content-Type', 'text/csv');
			res.setHeader('Content-Disposition', `attachment; filename="doubts-export-${Date.now()}.csv"`);
			return res.send(csv);
		}

		return res.json({ success: true, count: doubts.length, doubts });
	} catch (error) {
		res.status(500).json({ success: false, message: error.message });
	}
};
const downloadAttachment = async (req, res) => {
  try {
    const { id, attachmentIndex } = req.params;

    const doubt = await Doubt.findById(id);

    if (!doubt || doubt.isDeleted) {
      return res.status(404).json({
        success: false,
        message: 'Doubt not found.',
      });
    }

    if (!canAccessDoubt(doubt, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied.',
      });
    }

    const index = Number(attachmentIndex);

    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= (doubt.attachments || []).length
    ) {
      return res.status(404).json({
        success: false,
        message: 'Attachment not found.',
      });
    }

    const attachment = doubt.attachments[index];

    if (!attachment) {
      return res.status(404).json({
        success: false,
        message: 'Attachment not found.',
      });
    }

    const isPdf =
      attachment.attachmentType === 'pdf' ||
      attachment.mimeType === 'application/pdf';

    if (!isPdf) {
      return res.status(400).json({
        success: false,
        message: 'Only PDF attachments can be downloaded through this endpoint.',
      });
    }

    if (!attachment.publicId) {
      return res.status(404).json({
        success: false,
        message: 'Attachment storage reference is missing.',
      });
    }

    const resourceType = attachment.resourceType || 'raw';

    const url = cloudinaryService.getSignedUrl(
      attachment.publicId,
      resourceType,
      900
    );

    if (!url) {
      return res.status(500).json({
        success: false,
        message: 'Unable to generate secure download URL.',
      });
    }

    return res.json({
      success: true,
      url,
      filename:
        attachment.originalFilename ||
        `doubt-attachment-${index + 1}.pdf`,
      mimeType: attachment.mimeType || 'application/pdf',
      fileSize: attachment.fileSize || 0,
    });
  } catch (error) {
    console.error('[Doubt PDF Download]', error);

    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to generate download URL.',
    });
  }
};


const downloadReplyAttachment = async (req, res) => {
  try {
    const {
      doubtId,
      replyId,
      attachmentIndex,
    } = req.params;

    const doubt = await Doubt.findById(doubtId);

    if (!doubt || doubt.isDeleted) {
      return res.status(404).json({
        success: false,
        message: 'Doubt not found.',
      });
    }

    if (!canAccessDoubt(doubt, req.user)) {
      return res.status(403).json({
        success: false,
        message: 'Access denied.',
      });
    }

    const reply = await DoubtReply.findOne({
      _id: replyId,
      doubtId: doubt._id,
      isDeleted: false,
    });

    if (!reply) {
      return res.status(404).json({
        success: false,
        message: 'Reply not found.',
      });
    }

    const index = Number(attachmentIndex);

    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= (reply.attachments || []).length
    ) {
      return res.status(404).json({
        success: false,
        message: 'Reply attachment not found.',
      });
    }

    const attachment = reply.attachments[index];

    if (!attachment) {
      return res.status(404).json({
        success: false,
        message: 'Reply attachment not found.',
      });
    }

    const isPdf =
      attachment.attachmentType === 'pdf' ||
      attachment.mimeType === 'application/pdf';

    if (!isPdf) {
      return res.status(400).json({
        success: false,
        message: 'Only PDF attachments can be downloaded through this endpoint.',
      });
    }

    if (!attachment.publicId) {
      return res.status(404).json({
        success: false,
        message: 'Attachment storage reference is missing.',
      });
    }

    const resourceType = attachment.resourceType || 'raw';

    const url = cloudinaryService.getSignedUrl(
      attachment.publicId,
      resourceType,
      900
    );

    if (!url) {
      return res.status(500).json({
        success: false,
        message: 'Unable to generate secure download URL.',
      });
    }

    return res.json({
      success: true,
      url,
      filename:
        attachment.originalFilename ||
        `reply-attachment-${index + 1}.pdf`,
      mimeType: attachment.mimeType || 'application/pdf',
      fileSize: attachment.fileSize || 0,
    });
  } catch (error) {
    console.error('[Doubt Reply PDF Download]', error);

    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to generate download URL.',
    });
  }
};

const listTeacherSummaries = async (req, res) => {
try {
if (req.user.role !== 'admin') return res.status(403).json({ success: false, message: 'Admin only' });
const match = { isDeleted: false };
if (req.query.status) match.status = String(req.query.status);
const rows = await Doubt.aggregate([
{ $match: match },
{ $unwind: '$assignedTeachers' },
{ $sort: { lastActivityAt: -1, createdAt: -1 } },
{
$group: {
_id: '$assignedTeachers',
doubtCount: { $sum: 1 },
openCount: { $sum: { $cond: [{ $eq: ['$status', 'open'] }, 1, 0] } },
lastActivityAt: { $first: { $ifNull: ['$lastActivityAt', '$createdAt'] } },
lastTitle: { $first: '$title' },
students: { $addToSet: '$studentId' },
},
},
{ $project: { doubtCount: 1, openCount: 1, lastActivityAt: 1, lastTitle: 1, studentCount: { $size: '$students' } } },
]);
const teachers = await User.find({ _id: { $in: rows.map((r) => r._id) } })
.select('name displayName profilePic subjects')
.lean();
const byId = new Map(teachers.map((t) => [String(t._id), t]));
const list = rows
.filter((r) => byId.has(String(r._id)))
.map((r) => ({ ...r, teacher: byId.get(String(r._id)) }))
.sort((a, b) => new Date(b.lastActivityAt) - new Date(a.lastActivityAt));
res.json({ success: true, teachers: list });
} catch (error) {
console.error('listTeacherSummaries error', error);
res.status(500).json({ success: false, message: 'Unable to load teacher conversations' });
}
};
module.exports = {
  listTeacherSummaries,
  getTeacherSearch,
  uploadDoubtAttachment,
  createDoubt,
  listDoubts,
  getDoubtDetail,
  addReply,
  updateDoubtStatus,
  reassignTeachers,
  deleteAbusiveContent,
  getDashboardMetrics,
  getRetentionSettings,
  updateRetentionSettings,
  exportDoubts,
  downloadAttachment,
  downloadReplyAttachment,
};

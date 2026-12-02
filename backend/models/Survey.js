import mongoose from 'mongoose';

const conditionSchema = new mongoose.Schema({
  questionId: { type: mongoose.Schema.Types.ObjectId, required: true },
  operator: { type: String, enum: ['equals', 'not-equals'], required: true },
  value: { type: String, required: true, trim: true }
}, { _id: false });

const conditionRuleSchema = new mongoose.Schema({
  questionId: { type: mongoose.Schema.Types.ObjectId, required: true },
  operator: {
    type: String,
    enum: ['equals', 'not-equals', 'contains', 'not-contains', 'answered', 'unanswered'],
    required: true
  },
  value: { type: String, default: '', trim: true }
}, { _id: false });

const conditionGroupSchema = new mongoose.Schema({
  logic: { type: String, enum: ['and', 'or'], required: true },
  rules: { type: [conditionRuleSchema], required: true }
}, { _id: false });

const questionSchema = new mongoose.Schema({
  questionText: { type: String, default: '', trim: true },
  description: { type: String, default: '', trim: true },
  type: {
    type: String,
    enum: [
      'short-text',
      'long-text',
      'single-choice',
      'multiple-choice',
      'dropdown',
      'rating',
      'linear-scale',
      'yes-no',
      'date',
      'date-picker',
      'nps',
      'star-rating',
      'emoji-rating',
      'ranking',
      'matrix',
      'slider',
      'file-upload'
    ],
    required: true
  },
  options: { type: [String], default: [] },
  scaleMin: { type: Number, default: 1 },
  scaleMax: { type: Number, default: 5 },
  scaleMinLabel: { type: String, default: '', trim: true },
  scaleMaxLabel: { type: String, default: '', trim: true },
  matrixRows: { type: [String], default: [] },
  matrixColumns: { type: [String], default: [] },
  required: { type: Boolean, default: false },
  condition: { type: conditionSchema, default: undefined },
  conditionGroup: { type: conditionGroupSchema, default: undefined }
});

const surveySchema = new mongoose.Schema({
  title: { type: String, default: '', trim: true },
  description: { type: String, default: '', trim: true },
  questions: { type: [questionSchema], default: [] },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  status: {
    type: String,
    enum: ['draft', 'published', 'closed', 'archived'],
    default: 'draft'
  },
  autosaveRevision: { type: Number, default: 0, min: 0 },
  lastAutosaveRequestId: { type: String, default: '' }
}, { timestamps: true });

export default mongoose.model('Survey', surveySchema);

// Quizzes on a subject: multiple-choice questions the AI writes from its
// notes and resources. The backend writes a quiz; the app reads it straight
// from Interlude, and records the learner's answers and score when they
// finish.

import type { Row } from 'interlude-sdk';

import { api } from '../api';
import { interlude } from './interlude';
import { readTable } from './offline';

export type QuizQuestion = { prompt: string; choices: string[]; answer: number; explanation: string };

export type Quiz = {
  id: string;
  subjectId: string;
  questions: QuizQuestion[];
  /** The learner's choice per question, once finished. */
  answers: number[] | null;
  score: number | null;
  total: number;
  finishedAt: string | null;
  createdAt: string;
};

const str = (v: unknown) => (typeof v === 'string' ? v : '');

const toQuiz = (r: Row): Quiz => ({
  id: str(r.id),
  subjectId: str(r.subject_id),
  questions: Array.isArray(r.questions)
    ? (r.questions as Record<string, unknown>[]).map((q) => ({
        prompt: str(q.prompt),
        choices: Array.isArray(q.choices) ? q.choices.map(String) : [],
        answer: typeof q.answer_index === 'number' ? q.answer_index : 0,
        explanation: str(q.explanation),
      }))
    : [],
  answers: Array.isArray(r.answers) ? r.answers.map(Number) : null,
  score: typeof r.score === 'number' ? r.score : null,
  total: typeof r.total === 'number' ? r.total : 0,
  finishedAt: str(r.finished_at) || null,
  createdAt: str(r.created_at),
});

/** Has the AI write a quiz of n questions on a subject; returns its ID. */
export async function makeQuiz(subjectId: string, n: 5 | 10 | 20): Promise<string> {
  const made = await api.study.MakeQuiz(subjectId, { questions: n });
  return made.id;
}

export async function getQuiz(id: string): Promise<Quiz> {
  return toQuiz(await readTable('quizzes').get(id));
}

/** A subject's finished quizzes, newest first. */
export async function finishedQuizzes(subjectId: string): Promise<Quiz[]> {
  const rows = await readTable('quizzes').list({
    filters: [
      { column: 'subject_id', op: 'eq', value: subjectId },
      { column: 'finished_at', op: 'is', value: 'not_null' },
    ],
    orderBy: 'finished_at',
    order: 'DESC',
    limit: 20,
  });
  return rows.map(toQuiz);
}

/** Records how the learner did. */
export async function finishQuiz(id: string, answers: number[], score: number): Promise<void> {
  await interlude.table('quizzes').update(id, { answers, score, finished_at: new Date().toISOString() });
}

/** Deletes a subject's quizzes, when the subject is deleted. */
export async function deleteQuizzes(subjectId: string): Promise<void> {
  const rows = await interlude.table('quizzes').list({ filters: [{ column: 'subject_id', op: 'eq', value: subjectId }], limit: 1000 });
  for (const r of rows) await interlude.table('quizzes').delete(str(r.id));
}

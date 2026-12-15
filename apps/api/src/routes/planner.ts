import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { lockProgress, recordProgress } from '../lib/progress.js';
import { requireAuth, requireOnboarded } from '../middleware/auth.js';

const plannerRouter = Router();
plannerRouter.use('/planner', requireAuth, requireOnboarded);

const taskSchema = z.object({
  title: z.string().trim().min(2).max(150),
  description: z.string().trim().max(1000).optional().nullable(),
  subjectId: z.string().trim().min(1).optional().nullable(),
  dueAt: z.string().datetime().optional().nullable(),
});
const taskUpdateSchema = taskSchema.partial().extend({ completed: z.boolean().optional() });

function publicTask(task: {
  id: string;
  title: string;
  description: string | null;
  subjectId: string | null;
  dueAt: Date | null;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: task.id,
    title: task.title,
    description: task.description,
    subjectId: task.subjectId,
    dueAt: task.dueAt?.toISOString() ?? null,
    completedAt: task.completedAt?.toISOString() ?? null,
    createdAt: task.createdAt.toISOString(),
    updatedAt: task.updatedAt.toISOString(),
  };
}

async function ensureOwnsSubject(userId: string, subjectId?: string | null) {
  if (!subjectId) return true;
  return Boolean(
    await prisma.subject.findFirst({ where: { id: subjectId, userId }, select: { id: true } }),
  );
}

plannerRouter.get('/planner/tasks', async (req, res) => {
  const querySchema = z.object({
    filter: z.enum(['all', 'open', 'completed']).default('all'),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  });
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Invalid planner query.' });
  }

  const tasks = await prisma.plannerTask.findMany({
    where: {
      userId: req.user!.id,
      ...(parsed.data.filter === 'open' ? { completedAt: null } : {}),
      ...(parsed.data.filter === 'completed' ? { completedAt: { not: null } } : {}),
    },
    orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }],
    take: parsed.data.limit,
  });
  return res.status(200).json({ success: true, data: tasks.map(publicTask) });
});

plannerRouter.post('/planner/tasks', async (req, res) => {
  const parsed = taskSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: 'Please provide a valid planner task.',
      errors: parsed.error.flatten().fieldErrors,
    });
  }
  if (!(await ensureOwnsSubject(req.user!.id, parsed.data.subjectId))) {
    return res.status(404).json({ success: false, message: 'Subject not found.' });
  }

  const task = await prisma.plannerTask.create({
    data: {
      userId: req.user!.id,
      title: parsed.data.title,
      description: parsed.data.description ?? null,
      subjectId: parsed.data.subjectId ?? null,
      dueAt: parsed.data.dueAt ? new Date(parsed.data.dueAt) : null,
    },
  });
  return res.status(201).json({ success: true, message: 'Task created.', data: publicTask(task) });
});

plannerRouter.patch('/planner/tasks/:id', async (req, res) => {
  const parsed = taskUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ success: false, message: 'Please provide valid task updates.' });
  }

  const existing = await prisma.plannerTask.findFirst({
    where: { id: req.params.id, userId: req.user!.id },
  });
  if (!existing) return res.status(404).json({ success: false, message: 'Task not found.' });
  if (
    parsed.data.subjectId !== undefined &&
    !(await ensureOwnsSubject(req.user!.id, parsed.data.subjectId))
  ) {
    return res.status(404).json({ success: false, message: 'Subject not found.' });
  }

  const { completed, dueAt, ...fields } = parsed.data;
  const userId = req.user!.id;
  const task = await prisma.$transaction(async (tx) => {
    await lockProgress(tx, userId);
    const current = await tx.plannerTask.findFirst({ where: { id: existing.id, userId } });
    if (!current) return null;
    const now = new Date();
    const task = await tx.plannerTask.update({
      where: { id: existing.id },
      data: {
        ...fields,
        ...(dueAt !== undefined ? { dueAt: dueAt ? new Date(dueAt) : null } : {}),
        ...(completed !== undefined
          ? { completedAt: completed ? (current.completedAt ?? now) : null }
          : {}),
      },
    });
    if (completed && !current.completedAt) {
      await recordProgress(tx, {
        userId,
        kind: 'task',
        sourceId: task.id,
        subjectId: task.subjectId,
        now,
      });
    }
    return task;
  });
  if (!task) return res.status(404).json({ success: false, message: 'Task not found.' });
  return res.status(200).json({ success: true, message: 'Task updated.', data: publicTask(task) });
});

plannerRouter.delete('/planner/tasks/:id', async (req, res) => {
  const existing = await prisma.plannerTask.findFirst({
    where: { id: req.params.id, userId: req.user!.id },
    select: { id: true },
  });
  if (!existing) return res.status(404).json({ success: false, message: 'Task not found.' });
  await prisma.plannerTask.delete({ where: { id: existing.id } });
  return res.status(200).json({ success: true, message: 'Task deleted.' });
});

export { plannerRouter };

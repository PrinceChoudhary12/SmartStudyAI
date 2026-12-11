import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma.js';
import { lockSubjectNames } from '../lib/subjects.js';
import { requireAuth } from '../middleware/auth.js';

const profileRouter = Router();
profileRouter.use(requireAuth);

const profileSchema = z
  .object({
    educationLevel: z.enum([
      'school',
      'diploma',
      'undergraduate',
      'postgraduate',
      'doctoral',
      'professional',
      'competitive_exam',
      'other',
    ]),
    course: z.string().trim().min(2).max(120),
    specialization: z.string().trim().max(120).optional().nullable(),
    studyGoals: z.string().trim().max(500).optional().nullable(),
    institution: z.string().trim().max(200).optional().nullable(),
    courseStartYear: z
      .number()
      .int()
      .min(1900)
      .max(new Date().getFullYear() + 10)
      .optional()
      .nullable(),
    currentYear: z.string().trim().max(40).optional().nullable(),
    academicSystem: z.enum(['grade', 'year', 'semester', 'term', 'custom']),
    currentTerm: z.string().trim().max(60).optional().nullable(),
    courseDurationYears: z.number().positive().max(20).optional().nullable(),
    customAcademicDetails: z.string().trim().max(120).optional().nullable(),
    subjectNames: z.array(z.string().trim().min(1).max(100)).min(1).max(30),
  })
  .strict()
  .superRefine((profile, context) => {
    const normalizedNames = profile.subjectNames.map((name) => name.toLocaleLowerCase());
    if (new Set(normalizedNames).size !== normalizedNames.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['subjectNames'],
        message: 'Subject names must be unique.',
      });
    }
    if (profile.academicSystem === 'custom' && !profile.customAcademicDetails?.trim()) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['customAcademicDetails'],
        message: 'Describe your academic structure.',
      });
    }
  });

function publicProfile(profile: {
  educationLevel: string;
  course: string;
  specialization: string | null;
  institution: string | null;
  studyGoals: string | null;
  courseStartYear: number | null;
  currentYear: string | null;
  academicSystem: string;
  currentTerm: string | null;
  courseDurationYears: number | null;
  customAcademicDetails: string | null;
  subjectNames: string[];
  onboardingCompletedAt: Date | null;
  updatedAt: Date;
}) {
  return {
    educationLevel: profile.educationLevel,
    course: profile.course,
    specialization: profile.specialization,
    institution: profile.institution,
    studyGoals: profile.studyGoals,
    courseStartYear: profile.courseStartYear,
    currentYear: profile.currentYear,
    academicSystem: profile.academicSystem,
    currentTerm: profile.currentTerm,
    courseDurationYears: profile.courseDurationYears,
    customAcademicDetails: profile.customAcademicDetails,
    subjectNames: profile.subjectNames,
    onboardingComplete: profile.onboardingCompletedAt !== null,
    updatedAt: profile.updatedAt.toISOString(),
  };
}

profileRouter.get('/profile', async (req, res) => {
  const profile = await prisma.educationProfile.findUnique({ where: { userId: req.user!.id } });
  return res.status(200).json({ success: true, data: profile ? publicProfile(profile) : null });
});

profileRouter.put('/profile', async (req, res) => {
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      success: false,
      message: 'Please provide valid education and subject details.',
      errors: parsed.error.flatten().fieldErrors,
    });
  }

  const profile = await prisma.$transaction(async (transaction) => {
    await lockSubjectNames(transaction, req.user!.id);
    const saved = await transaction.educationProfile.upsert({
      where: { userId: req.user!.id },
      create: {
        userId: req.user!.id,
        ...parsed.data,
        onboardingCompletedAt: new Date(),
      },
      update: {
        ...parsed.data,
        onboardingCompletedAt: new Date(),
      },
    });

    const existingSubjects = await transaction.subject.findMany({
      where: {
        userId: req.user!.id,
        OR: parsed.data.subjectNames.map((name) => ({
          name: { equals: name, mode: 'insensitive' },
        })),
      },
      select: { name: true },
    });
    const existingNames = new Set(
      existingSubjects.map((subject) => subject.name.toLocaleLowerCase()),
    );
    const missingSubjects = parsed.data.subjectNames.filter(
      (name) => !existingNames.has(name.toLocaleLowerCase()),
    );

    if (missingSubjects.length > 0) {
      await transaction.subject.createMany({
        data: missingSubjects.map((name) => ({ userId: req.user!.id, name })),
      });
    }

    return saved;
  });

  return res.status(200).json({
    success: true,
    message: 'Education profile saved.',
    data: publicProfile(profile),
  });
});

export { profileRouter };

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        name: string;
        createdAt: Date;
        updatedAt: Date;
        onboardingComplete: boolean;
      };
    }
  }
}

export {};

import { z } from 'zod';

export const instructionSchema = z.object({
  id: z.string().min(1),
  target: z.enum(['husband', 'wife', 'both']),
  title: z.string().min(1).max(30),
  instruction: z.string().min(1).max(120),
  voiceText: z.string().min(1).max(120),
  priority: z.number().int().min(1).max(5),
  waitForConfirmation: z.boolean(),
});

export const instructionListSchema = z.array(instructionSchema).min(1);
export type Instruction = z.infer<typeof instructionSchema>;

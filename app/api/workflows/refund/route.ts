import { z } from 'zod'

const RefundRequestSchema = z.object({
  userId: z.string(),
  orderId: z.string(),
  amount: z.number().positive(),
  reason: z.string(),
  userTier: z.enum(['basic', 'premium', 'enterprise']).default('basic'),
})

interface RefundResult {
  status: 'approved' | 'pending' | 'denied'
  message: string
  refundId?: string
  eta?: string
  approver?: string
  requiresReview?: boolean
}

export async function POST(req: Request): Promise<Response> {
  const body = await req.json()
  
  const parsed = RefundRequestSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ 
      error: 'Invalid request', 
      details: parsed.error.issues 
    }, { status: 400 })
  }

  const { userId, orderId, amount, reason, userTier } = parsed.data

  // Smart routing based on amount and user tier
  const autoApprove = shouldAutoApprove(amount, userTier)

  if (autoApprove) {
    // Instant approval - no human needed
    const refund = await processRefund(userId, orderId, amount)
    
    return Response.json({
      status: 'approved',
      message: `Refund of $${amount.toFixed(2)} approved automatically.`,
      refundId: refund.id,
      eta: '2-3 business days',
      approver: 'auto-approval-system',
    } satisfies RefundResult)
  }

  // Human approval needed for larger amounts
  const reviewTicket = await createReviewTicket(userId, orderId, amount, reason, userTier)

  return Response.json({
    status: 'pending',
    message: `Refund of $${amount.toFixed(2)} requires review. Your request has been submitted.`,
    refundId: reviewTicket.id,
    eta: 'Within 24 hours',
    requiresReview: true,
  } satisfies RefundResult)
}

function shouldAutoApprove(amount: number, userTier: string): boolean {
  const thresholds: Record<string, number> = {
    basic: 25,
    premium: 50,
    enterprise: 200,
  }
  
  return amount <= (thresholds[userTier] || 25)
}

async function processRefund(userId: string, orderId: string, amount: number) {
  // Simulate refund processing
  await new Promise(resolve => setTimeout(resolve, 500))
  
  return {
    id: `ref_${Date.now()}_${Math.random().toString(36).substring(7)}`,
    userId,
    orderId,
    amount,
    processedAt: new Date().toISOString(),
    status: 'completed',
  }
}

async function createReviewTicket(
  userId: string, 
  orderId: string, 
  amount: number, 
  reason: string,
  userTier: string
) {
  // Simulate creating a review ticket
  await new Promise(resolve => setTimeout(resolve, 200))
  
  return {
    id: `review_${Date.now()}_${Math.random().toString(36).substring(7)}`,
    userId,
    orderId,
    amount,
    reason,
    userTier,
    status: 'pending_review',
    createdAt: new Date().toISOString(),
    priority: amount > 100 ? 'high' : 'normal',
  }
}

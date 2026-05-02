import { generateText, tool } from 'ai'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import type { Escalation, ReasoningTrace } from '@/lib/types/database'

const ESCALATION_SYSTEM_PROMPT = `You are an escalation prediction specialist.

Your job is to analyze support tickets BEFORE they are resolved and predict:
1. Will this ticket likely require human intervention?
2. What factors indicate escalation risk?
3. What preemptive actions can reduce escalation?

## Risk Factors to Consider:
- Customer frustration level (language, caps, punctuation)
- Issue complexity (multiple systems, unique edge cases)
- Previous escalation history
- Financial impact (large amounts, legal implications)
- Time sensitivity (deadlines, urgent requests)
- Emotional content (threats to leave, complaints about service)
- VIP/enterprise indicators

## Escalation Probability Scale:
- 0.0-0.3: Low risk - AI can handle
- 0.3-0.6: Medium risk - Monitor closely
- 0.6-0.8: High risk - Consider early escalation
- 0.8-1.0: Critical - Immediate human review recommended

Be conservative - better to escalate unnecessarily than miss a critical situation.`

export interface EscalationResult {
  escalation: Escalation
  traces: ReasoningTrace[]
}

export async function runEscalationPredictor(
  ticketId: string,
  subject: string,
  description: string,
  sentimentScore?: number,
  previousEscalations?: number
): Promise<EscalationResult> {
  const supabase = await createClient()
  const traces: ReasoningTrace[] = []

  const result = await generateText({
    model: 'anthropic/claude-sonnet-4',
    system: ESCALATION_SYSTEM_PROMPT,
    messages: [{
      role: 'user',
      content: `Analyze this ticket for escalation risk:

Subject: ${subject}
Description: ${description}

${sentimentScore !== undefined ? `Sentiment Score: ${sentimentScore}` : ''}
${previousEscalations !== undefined ? `Previous Escalations: ${previousEscalations}` : ''}

Predict the likelihood of needing human intervention.`
    }],
    tools: {
      predictEscalation: tool({
        description: 'Submit escalation prediction',
        inputSchema: z.object({
          probability: z.number().min(0).max(1).describe('Escalation probability (0-1)'),
          risk_factors: z.array(z.string()).describe('Identified risk factors'),
          recommended_action: z.string().describe('Recommended preemptive action'),
          urgency: z.enum(['low', 'medium', 'high', 'critical']).describe('Urgency level'),
          reasoning: z.array(z.string()).describe('Step-by-step reasoning')
        })
      })
    },
    maxSteps: 2
  })

  const predictionTool = result.steps.flatMap(s => s.toolCalls).find(tc => tc.toolName === 'predictEscalation')

  if (!predictionTool) {
    const { data: savedEscalation } = await supabase.from('escalations').insert({
      ticket_id: ticketId,
      escalation_probability: 0.2,
      risk_factors: ['Unable to analyze'],
      recommended_action: 'Proceed with AI resolution'
    }).select().single()

    return {
      escalation: savedEscalation as Escalation,
      traces: []
    }
  }

  const args = predictionTool.args as {
    probability: number
    risk_factors: string[]
    recommended_action: string
    urgency: string
    reasoning: string[]
  }

  for (let i = 0; i < args.reasoning.length; i++) {
    const trace: ReasoningTrace = {
      id: crypto.randomUUID(),
      ticket_id: ticketId,
      agent_type: 'escalation',
      step_number: i + 1,
      thought: args.reasoning[i],
      confidence: args.probability,
      iteration: 1,
      created_at: new Date().toISOString()
    }
    traces.push(trace)

    await supabase.from('reasoning_traces').insert({
      ticket_id: ticketId,
      agent_type: 'escalation',
      step_number: i + 1,
      thought: args.reasoning[i],
      confidence: args.probability,
      iteration: 1
    })
  }

  const { data: savedEscalation } = await supabase.from('escalations').insert({
    ticket_id: ticketId,
    escalation_probability: args.probability,
    risk_factors: args.risk_factors,
    recommended_action: args.recommended_action,
    was_escalated: args.probability >= 0.8
  }).select().single()

  if (args.probability >= 0.8) {
    await supabase.from('tickets').update({
      status: 'escalated',
      priority: 'critical'
    }).eq('id', ticketId)
  }

  return {
    escalation: savedEscalation as Escalation,
    traces
  }
}

export async function analyzeSentiment(text: string): Promise<{ score: number; frustration: number }> {
  const result = await generateText({
    model: 'openai/gpt-4o-mini',
    messages: [{
      role: 'user',
      content: `Analyze the sentiment of this text and return JSON only:
"${text}"

Return: { "score": <-1 to 1, negative to positive>, "frustration": <1 to 10> }`
    }]
  })

  try {
    const match = result.text.match(/\{[\s\S]*\}/)
    if (match) {
      return JSON.parse(match[0])
    }
  } catch {
    // Default neutral
  }
  
  return { score: 0, frustration: 5 }
}

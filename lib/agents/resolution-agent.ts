import { streamText } from 'ai'
import { createClient } from '@/lib/supabase/server'
import type { Diagnosis, Resolution, ReasoningTrace } from '@/lib/types/database'

const RESOLUTION_SYSTEM_PROMPT = `You are an expert customer support resolution specialist.

Your goal is to craft the perfect response that:
1. Acknowledges the customer's frustration/concern
2. Explains what happened (root cause)
3. Provides clear, actionable steps to resolve
4. Sets appropriate expectations
5. Offers additional help or resources

## Tone Guidelines:
- professional: Clear, formal, business-appropriate
- empathetic: Warm, understanding, acknowledges emotions
- casual: Friendly, conversational, approachable
- formal: Very proper, suitable for enterprise/legal contexts

Match your tone to the situation. High frustration = more empathetic. Technical users = can be more direct.

## Structure:
1. Opening acknowledgment (1-2 sentences)
2. Brief explanation of root cause (2-3 sentences)
3. Resolution steps (numbered list if multiple)
4. Follow-up offer (1 sentence)
5. Closing

Keep responses concise but complete. Aim for 150-250 words.`

export interface ResolutionResult {
  resolution: Resolution
  traces: ReasoningTrace[]
}

export async function runResolutionAgent(
  ticketId: string,
  diagnosis: Diagnosis,
  customerName?: string,
  tone: 'professional' | 'empathetic' | 'casual' | 'formal' = 'empathetic'
): Promise<ResolutionResult> {
  const supabase = await createClient()

  const result = streamText({
    model: 'openai/gpt-4o',
    system: RESOLUTION_SYSTEM_PROMPT,
    messages: [{
      role: 'user',
      content: `Generate a ${tone} customer support response for:

Diagnosis:
- Root Cause: ${diagnosis.root_cause}
- Category: ${diagnosis.category}
- Confidence: ${(diagnosis.confidence * 100).toFixed(0)}%
- Affected Systems: ${diagnosis.affected_systems?.join(', ') || 'N/A'}
- Suggested Actions: ${diagnosis.suggested_actions?.join(', ') || 'Standard resolution'}

Customer: ${customerName || 'Valued Customer'}

Craft a response that resolves this issue effectively.`
    }]
  })

  let responseText = ''
  for await (const chunk of result.textStream) {
    responseText += chunk
  }

  const { data: savedResolution } = await supabase.from('resolutions').insert({
    ticket_id: ticketId,
    diagnosis_id: diagnosis.id,
    response_text: responseText,
    tone,
    actions_taken: diagnosis.suggested_actions || [],
    follow_up_required: false,
    customer_satisfaction_predicted: 0.85
  }).select().single()

  return { 
    resolution: savedResolution as Resolution, 
    traces: [] 
  }
}

export async function* streamResolutionAgent(
  ticketId: string,
  diagnosis: Diagnosis,
  customerName?: string,
  tone: 'professional' | 'empathetic' | 'casual' | 'formal' = 'empathetic'
): AsyncGenerator<{ type: string; data: unknown }> {
  const supabase = await createClient()

  yield { type: 'status', data: { stage: 'generating', message: 'Crafting resolution...' } }

  try {
    const result = streamText({
      model: 'anthropic/claude-sonnet-4',
      system: RESOLUTION_SYSTEM_PROMPT,
      messages: [{
        role: 'user',
        content: `Generate a ${tone} customer support response for:

Diagnosis:
- Root Cause: ${diagnosis.root_cause}
- Category: ${diagnosis.category}
- Confidence: ${(diagnosis.confidence * 100).toFixed(0)}%
- Suggested Actions: ${diagnosis.suggested_actions?.join(', ') || 'Standard resolution'}

Customer: ${customerName || 'Valued Customer'}

Write the response directly - be helpful and clear.`
      }]
    })

    let fullText = ''
    for await (const chunk of result.textStream) {
      fullText += chunk
      yield { type: 'text', data: { chunk, full: fullText } }
    }

    const { data: savedResolution } = await supabase.from('resolutions').insert({
      ticket_id: ticketId,
      diagnosis_id: diagnosis.id,
      response_text: fullText,
      tone,
      actions_taken: diagnosis.suggested_actions || [],
      follow_up_required: false,
      customer_satisfaction_predicted: 0.85
    }).select().single()

    yield { type: 'resolution_complete', data: { resolution: savedResolution } }
  } catch (error) {
    console.error('[v0] Resolution streaming error:', error)
    
    // Create fallback resolution
    const fallbackText = `Dear ${customerName || 'Valued Customer'},

Thank you for reaching out to us. We understand your concern regarding "${diagnosis.root_cause}".

Our team has reviewed your case and we're taking the following steps to resolve this:
${diagnosis.suggested_actions?.map((a, i) => `${i + 1}. ${a}`).join('\n') || '1. We are investigating the issue\n2. We will follow up within 24 hours'}

Please don't hesitate to reach out if you have any questions.

Best regards,
Support Team`

    const { data: savedResolution } = await supabase.from('resolutions').insert({
      ticket_id: ticketId,
      diagnosis_id: diagnosis.id,
      response_text: fallbackText,
      tone,
      actions_taken: diagnosis.suggested_actions || [],
      follow_up_required: true,
      customer_satisfaction_predicted: 0.7
    }).select().single()

    yield { type: 'text', data: { chunk: fallbackText, full: fallbackText } }
    yield { type: 'resolution_complete', data: { resolution: savedResolution } }
  }
}

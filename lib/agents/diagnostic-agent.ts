import { generateText, tool } from 'ai'
import { z } from 'zod'
import { createClient } from '@/lib/supabase/server'
import type { Diagnosis, ReasoningTrace, AgentType } from '@/lib/types/database'

const DIAGNOSTIC_SYSTEM_PROMPT = `You are a senior support diagnostician with expertise in root cause analysis.

Your task is to analyze customer support tickets and provide precise diagnoses.

## Analysis Framework:
1. **Symptom Extraction**: Identify explicit and implicit symptoms
2. **Context Analysis**: Consider customer history, sentiment, and urgency
3. **Pattern Matching**: Compare with known issue patterns
4. **Root Cause Identification**: Determine the underlying cause, not just symptoms
5. **Confidence Assessment**: Rate your confidence based on available evidence

## Output Requirements:
- Be specific and actionable
- Identify affected systems/components
- Suggest concrete next steps
- Rate confidence honestly (0.0-1.0)

## Categories:
- billing: Payment, subscription, pricing issues
- technical: Bugs, errors, feature malfunctions
- account: Login, access, permissions, settings
- shipping: Delivery, tracking, returns
- product: Quality, compatibility, usage questions
- general: Other inquiries`

const CRITIC_SYSTEM_PROMPT = `You are a critical analyst reviewing support diagnoses.

Your role is to identify weaknesses, blind spots, and improvement opportunities in diagnoses.

## Critique Framework:
1. **Completeness**: Are all symptoms addressed?
2. **Accuracy**: Does the diagnosis match the evidence?
3. **Specificity**: Is the root cause precise enough to act on?
4. **Alternatives**: Are other explanations considered?
5. **Risk Assessment**: Are edge cases or complications noted?

Be constructive but thorough. Identify specific improvements.`

export interface DiagnosticResult {
  diagnosis: Diagnosis
  traces: ReasoningTrace[]
}

export async function runDiagnosticAgent(
  ticketId: string,
  subject: string,
  description: string,
  customerContext?: { name?: string; email?: string; history?: string },
  iterations: number = 3
): Promise<DiagnosticResult> {
  const supabase = await createClient()
  const traces: ReasoningTrace[] = []
  let currentDiagnosis: Partial<Diagnosis> | null = null
  
  for (let iteration = 1; iteration <= iterations; iteration++) {
    const diagnosisPrompt = iteration === 1
      ? `Analyze this support ticket:
Subject: ${subject}
Description: ${description}
${customerContext?.name ? `Customer: ${customerContext.name}` : ''}
${customerContext?.history ? `History: ${customerContext.history}` : ''}`
      : `Improve your previous diagnosis based on this critique:
Previous Diagnosis: ${currentDiagnosis?.root_cause}
Critique: ${currentDiagnosis?.critique}
Improvements needed: ${currentDiagnosis?.critique_improvements?.join(', ')}

Original ticket:
Subject: ${subject}
Description: ${description}`

    const diagnosisResult = await generateText({
      model: 'anthropic/claude-sonnet-4',
      system: DIAGNOSTIC_SYSTEM_PROMPT,
      messages: [{ role: 'user', content: diagnosisPrompt }],
      tools: {
        diagnose: tool({
          description: 'Submit a diagnosis for the support ticket',
          inputSchema: z.object({
            root_cause: z.string().describe('The identified root cause of the issue'),
            confidence: z.number().min(0).max(1).describe('Confidence in this diagnosis (0-1)'),
            category: z.string().describe('Primary category: billing, technical, account, shipping, product, general'),
            sub_category: z.string().nullable().describe('More specific sub-category'),
            affected_systems: z.array(z.string()).describe('Systems or components affected'),
            suggested_actions: z.array(z.string()).describe('Recommended actions to resolve'),
            reasoning_steps: z.array(z.string()).describe('Step-by-step reasoning that led to this diagnosis')
          })
        })
      },
      maxSteps: 3
    })

    const diagnoseTool = diagnosisResult.steps.flatMap(s => s.toolCalls).find(tc => tc.toolName === 'diagnose')
    
    if (!diagnoseTool) {
      throw new Error('Diagnostic agent failed to produce diagnosis')
    }

    const diagArgs = diagnoseTool.args as {
      root_cause: string
      confidence: number
      category: string
      sub_category: string | null
      affected_systems: string[]
      suggested_actions: string[]
      reasoning_steps: string[]
    }

    for (let i = 0; i < diagArgs.reasoning_steps.length; i++) {
      const trace: ReasoningTrace = {
        id: crypto.randomUUID(),
        ticket_id: ticketId,
        agent_type: 'diagnostic' as AgentType,
        step_number: i + 1,
        thought: diagArgs.reasoning_steps[i],
        confidence: diagArgs.confidence,
        iteration,
        created_at: new Date().toISOString()
      }
      traces.push(trace)
      
      await supabase.from('reasoning_traces').insert({
        ticket_id: ticketId,
        agent_type: 'diagnostic',
        step_number: i + 1,
        thought: diagArgs.reasoning_steps[i],
        confidence: diagArgs.confidence,
        iteration
      })
    }

    currentDiagnosis = {
      id: crypto.randomUUID(),
      ticket_id: ticketId,
      root_cause: diagArgs.root_cause,
      confidence: diagArgs.confidence,
      category: diagArgs.category,
      sub_category: diagArgs.sub_category ?? undefined,
      affected_systems: diagArgs.affected_systems,
      suggested_actions: diagArgs.suggested_actions,
      iteration,
      is_final: iteration === iterations,
      created_at: new Date().toISOString()
    }

    if (iteration < iterations) {
      const critiqueResult = await generateText({
        model: 'anthropic/claude-sonnet-4',
        system: CRITIC_SYSTEM_PROMPT,
        messages: [{
          role: 'user',
          content: `Review this diagnosis:
Root Cause: ${currentDiagnosis.root_cause}
Confidence: ${currentDiagnosis.confidence}
Category: ${currentDiagnosis.category}
Affected Systems: ${currentDiagnosis.affected_systems?.join(', ')}
Suggested Actions: ${currentDiagnosis.suggested_actions?.join(', ')}

Original ticket:
Subject: ${subject}
Description: ${description}`
        }],
        tools: {
          critique: tool({
            description: 'Provide a critique of the diagnosis',
            inputSchema: z.object({
              critique: z.string().describe('Overall critique of the diagnosis'),
              improvements: z.array(z.string()).describe('Specific improvements to make'),
              confidence_adjustment: z.number().min(-0.3).max(0.3).describe('Suggested confidence adjustment')
            })
          })
        },
        maxSteps: 2
      })

      const critiqueTool = critiqueResult.steps.flatMap(s => s.toolCalls).find(tc => tc.toolName === 'critique')
      
      if (critiqueTool) {
        const critiqueArgs = critiqueTool.args as {
          critique: string
          improvements: string[]
          confidence_adjustment: number
        }
        
        currentDiagnosis.critique = critiqueArgs.critique
        currentDiagnosis.critique_improvements = critiqueArgs.improvements
        
        const criticTrace: ReasoningTrace = {
          id: crypto.randomUUID(),
          ticket_id: ticketId,
          agent_type: 'critic' as AgentType,
          step_number: 1,
          thought: `Critique: ${critiqueArgs.critique}\nImprovements: ${critiqueArgs.improvements.join('; ')}`,
          confidence: critiqueArgs.confidence_adjustment,
          iteration,
          created_at: new Date().toISOString()
        }
        traces.push(criticTrace)
        
        await supabase.from('reasoning_traces').insert({
          ticket_id: ticketId,
          agent_type: 'critic',
          step_number: 1,
          thought: criticTrace.thought,
          confidence: critiqueArgs.confidence_adjustment,
          iteration
        })
      }
    }
  }

  const { data: savedDiagnosis } = await supabase.from('diagnoses').insert({
    ticket_id: ticketId,
    root_cause: currentDiagnosis!.root_cause,
    confidence: currentDiagnosis!.confidence,
    category: currentDiagnosis!.category,
    sub_category: currentDiagnosis!.sub_category,
    affected_systems: currentDiagnosis!.affected_systems,
    suggested_actions: currentDiagnosis!.suggested_actions,
    iteration: currentDiagnosis!.iteration,
    is_final: true,
    critique: currentDiagnosis!.critique,
    critique_improvements: currentDiagnosis!.critique_improvements
  }).select().single()

  return {
    diagnosis: savedDiagnosis as Diagnosis,
    traces
  }
}

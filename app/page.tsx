'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { 
  Activity, 
  Brain, 
  Database, 
  RefreshCw, 
  Zap, 
  Send,
  AlertTriangle,
  CheckCircle2,
  Clock,
  TrendingUp,
  Sparkles,
  ArrowRight,
  MessageSquare,
  Shield,
  GitBranch,
  Lightbulb,
  BarChart3,
  Users
} from 'lucide-react'

interface StreamUpdate {
  type: string
  data: Record<string, unknown>
  timestamp: string
}

interface DashboardMetrics {
  total_tickets: number
  open_tickets: number
  resolved_today: number
  avg_resolution_time_ms: number
  auto_resolution_rate: number
  avg_confidence: number
  escalation_rate: number
  customer_satisfaction: number
}

interface Insight {
  id: string
  insight_type: string
  title: string
  description: string
  confidence: number
  potential_impact: string
  times_observed: number
}

interface Pattern {
  id: string
  pattern_signature: string
  keywords: string[]
  success_rate: number
  times_used: number
}

const SAMPLE_TICKETS = [
  // Easy - AI can handle (low escalation)
  {
    subject: "How do I export my data to CSV?",
    description: "Hi, I need to download my project data as a CSV file for a report. I looked in settings but could not find the export option. Where can I find this feature? Thanks!",
    difficulty: "easy",
    expectedOutcome: "AI Resolution"
  },
  {
    subject: "Question about subscription plans",
    description: "Hello, I am currently on the Basic plan and wondering what features I would get if I upgrade to Pro. Also, is there a monthly option or only annual? Thanks for your help.",
    difficulty: "easy",
    expectedOutcome: "AI Resolution"
  },
  // Medium - AI handles with detailed diagnosis
  {
    subject: "Cannot access my account after password reset",
    description: "I reset my password yesterday using the forgot password link, but now when I try to log in with the new password it says Invalid credentials. I have tried multiple times and even cleared my browser cache. This is frustrating!",
    difficulty: "medium",
    expectedOutcome: "AI Resolution"
  },
  {
    subject: "Payment declined but card works elsewhere",
    description: "I am trying to upgrade to the Pro plan but my credit card keeps getting declined. I just used the same card at Amazon with no issues. The error message just says Payment failed with no details. Can you help?",
    difficulty: "medium",
    expectedOutcome: "AI Resolution"
  },
  // Hard - Should be escalated
  {
    subject: "URGENT: All my data is gone after the update!!!",
    description: "I updated the app this morning and now ALL my projects are missing! I had 6 months of work in there! This is completely unacceptable. I need my data restored IMMEDIATELY or I will be contacting my lawyer. How could you let this happen?!?!",
    difficulty: "escalation",
    expectedOutcome: "Human Escalation"
  },
  {
    subject: "Security breach - unauthorized access to my account",
    description: "Someone has accessed my account without permission. I can see login history from locations I have never been to. They may have accessed sensitive business data. I need this investigated immediately and want to know what data was compromised.",
    difficulty: "escalation",
    expectedOutcome: "Human Escalation"
  }
]

export default function NexusDashboard() {
  const [activeTab, setActiveTab] = useState('orchestrate')
  const [isProcessing, setIsProcessing] = useState(false)
  const [subject, setSubject] = useState('')
  const [description, setDescription] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [streamUpdates, setStreamUpdates] = useState<StreamUpdate[]>([])
  const [currentStage, setCurrentStage] = useState('')
  const [resolution, setResolution] = useState('')
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null)
  const [insights, setInsights] = useState<Insight[]>([])
  const [patterns, setPatterns] = useState<Pattern[]>([])
  const [diagnosis, setDiagnosis] = useState<Record<string, unknown> | null>(null)
  const [escalation, setEscalation] = useState<Record<string, unknown> | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const streamRef = useRef<HTMLDivElement>(null)

  const loadMetrics = useCallback(async () => {
    try {
      const res = await fetch('/api/orchestrate')
      if (res.ok) {
        const data = await res.json()
        setMetrics(data)
      }
    } catch (error) {
      console.error('Failed to load metrics:', error)
    }
  }, [])

  const loadInsights = useCallback(async () => {
    try {
      const res = await fetch('/api/insights')
      if (res.ok) {
        const data = await res.json()
        setInsights(data.insights || [])
        setPatterns(data.patterns || [])
      }
    } catch (error) {
      console.error('Failed to load insights:', error)
    }
  }, [])

  const seedData = useCallback(async () => {
    try {
      await fetch('/api/seed', { method: 'POST' })
      await loadMetrics()
      await loadInsights()
    } catch (error) {
      console.error('Failed to seed data:', error)
    }
  }, [loadMetrics, loadInsights])

  useEffect(() => {
    seedData()
  }, [seedData])

  const loadSampleTicket = (index: number) => {
    const ticket = SAMPLE_TICKETS[index]
    setSubject(ticket.subject)
    setDescription(ticket.description)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!subject.trim() || !description.trim()) return

    setIsProcessing(true)
    setStreamUpdates([])
    setCurrentStage('')
    setResolution('')
    setDiagnosis(null)
    setEscalation(null)
    setErrorMessage(null)

    try {
      const response = await fetch('/api/orchestrate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject,
          description,
          customerName: customerName || undefined,
          priority: 'medium'
        })
      })

      if (!response.body) throw new Error('No response body')

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''

      while (true) {
        const { done, value } = await reader.read()
        if (done) break

        buffer += decoder.decode(value, { stream: true })
        const lines = buffer.split('\n\n')
        buffer = lines.pop() || ''

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            try {
              const update: StreamUpdate = JSON.parse(line.slice(6))
              setStreamUpdates(prev => [...prev, update])

              if (update.type === 'status') {
                setCurrentStage((update.data as { stage?: string }).stage || '')
              } else if (update.type === 'text') {
                setResolution(prev => prev + ((update.data as { chunk?: string }).chunk || ''))
              } else if (update.type === 'diagnosis') {
                setDiagnosis(update.data as Record<string, unknown>)
              } else if (update.type === 'escalation') {
                setEscalation(update.data as Record<string, unknown>)
} else if (update.type === 'complete') {
                                setCurrentStage('complete')
                                await loadMetrics()
                                await loadInsights()
                              } else if (update.type === 'error') {
                                setCurrentStage('error')
                                setErrorMessage(String((update.data as { message?: string }).message || 'Unknown error occurred'))
                              }

              if (streamRef.current) {
                streamRef.current.scrollTop = streamRef.current.scrollHeight
              }
            } catch {
              // Skip invalid JSON
            }
          }
        }
      }
    } catch (error) {
      console.error('Error:', error)
      setCurrentStage('error')
    } finally {
      setIsProcessing(false)
    }
  }

  const getStageProgress = () => {
    const stages = ['sentiment', 'ticket', 'memory', 'escalation_check', 'diagnosing', 'resolving', 'learning', 'complete']
    const index = stages.indexOf(currentStage)
    return index >= 0 ? ((index + 1) / stages.length) * 100 : 0
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border/40 bg-card/30 backdrop-blur-xl sticky top-0 z-50">
        <div className="container mx-auto px-6 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center nexus-glow">
                <Zap className="h-5 w-5 text-primary" />
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight">
                  <span className="nexus-gradient-text">NEXUS</span>
                  <span className="text-muted-foreground font-normal ml-2">AI</span>
                </h1>
                <p className="text-xs text-muted-foreground">
                  Multi-Agent Support Intelligence
                </p>
              </div>
            </div>
            
            <div className="flex items-center gap-3">
              <Badge variant="outline" className="gap-1.5 px-3 py-1 border-primary/30 text-primary">
                <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
                Live
              </Badge>
              <Button variant="outline" size="sm" onClick={seedData} className="gap-2">
                <RefreshCw className="h-3.5 w-3.5" />
                Reset Demo
              </Button>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-6 py-8">
        {/* Metrics Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          <MetricCard
            icon={<MessageSquare className="h-4 w-4" />}
            label="Total Tickets"
            value={metrics?.total_tickets || 0}
            trend={`${metrics?.open_tickets || 0} open`}
          />
          <MetricCard
            icon={<CheckCircle2 className="h-4 w-4" />}
            label="Resolved Today"
            value={metrics?.resolved_today || 0}
            trend={`${((metrics?.auto_resolution_rate || 0) * 100).toFixed(0)}% auto`}
            positive
          />
          <MetricCard
            icon={<Clock className="h-4 w-4" />}
            label="Avg Resolution"
            value={`${Math.round((metrics?.avg_resolution_time_ms || 0) / 1000)}s`}
            trend="AI-powered"
          />
          <MetricCard
            icon={<TrendingUp className="h-4 w-4" />}
            label="Confidence"
            value={`${((metrics?.avg_confidence || 0) * 100).toFixed(0)}%`}
            trend={`${((metrics?.escalation_rate || 0) * 100).toFixed(0)}% escalated`}
            positive={metrics?.avg_confidence !== undefined && metrics.avg_confidence > 0.8}
          />
        </div>

        {/* Main Content */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="bg-secondary/50 p-1">
            <TabsTrigger value="orchestrate" className="gap-2 data-[state=active]:bg-card">
              <Sparkles className="h-4 w-4" />
              Orchestrate
            </TabsTrigger>
            <TabsTrigger value="insights" className="gap-2 data-[state=active]:bg-card">
              <Lightbulb className="h-4 w-4" />
              Insights
            </TabsTrigger>
            <TabsTrigger value="memory" className="gap-2 data-[state=active]:bg-card">
              <Brain className="h-4 w-4" />
              Memory
            </TabsTrigger>
          </TabsList>

          {/* Orchestrate Tab */}
          <TabsContent value="orchestrate" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Input Panel */}
              <Card className="nexus-card">
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <MessageSquare className="h-5 w-5 text-primary" />
                    Support Ticket
                  </CardTitle>
                  <CardDescription>
                    Enter a ticket to process through the multi-agent system
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSubmit} className="space-y-4">
                    <div className="space-y-2">
                      <Input
                        placeholder="Subject line..."
                        value={subject}
                        onChange={e => setSubject(e.target.value)}
                        disabled={isProcessing}
                        className="bg-secondary/50"
                      />
                    </div>
                    <div className="space-y-2">
                      <Textarea
                        placeholder="Describe the issue in detail..."
                        value={description}
                        onChange={e => setDescription(e.target.value)}
                        disabled={isProcessing}
                        rows={6}
                        className="bg-secondary/50 resize-none"
                      />
                    </div>
                    <div className="space-y-2">
                      <Input
                        placeholder="Customer name (optional)"
                        value={customerName}
                        onChange={e => setCustomerName(e.target.value)}
                        disabled={isProcessing}
                        className="bg-secondary/50"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="submit"
                        disabled={isProcessing || !subject.trim() || !description.trim()}
                        className="flex-1 gap-2"
                      >
                        {isProcessing ? (
                          <>
                            <RefreshCw className="h-4 w-4 animate-spin" />
                            Processing...
                          </>
                        ) : (
                          <>
                            <Send className="h-4 w-4" />
                            Process Ticket
                          </>
                        )}
                      </Button>
                    </div>
                  </form>

                  <div className="mt-6 pt-4 border-t border-border/50">
                    <p className="text-xs text-muted-foreground mb-3">Try sample tickets (varying difficulty):</p>
                    <div className="grid grid-cols-2 gap-2">
                      {SAMPLE_TICKETS.map((ticket, i) => (
                        <Button
                          key={i}
                          variant="outline"
                          size="sm"
                          onClick={() => loadSampleTicket(i)}
                          disabled={isProcessing}
                          className={`text-xs justify-start h-auto py-2 px-3 ${
                            ticket.difficulty === 'easy' ? 'border-green-500/30 hover:border-green-500/50' :
                            ticket.difficulty === 'medium' ? 'border-yellow-500/30 hover:border-yellow-500/50' :
                            'border-red-500/30 hover:border-red-500/50'
                          }`}
                        >
                          <div className="flex flex-col items-start gap-1">
                            <span className="truncate max-w-full">{ticket.subject.slice(0, 30)}...</span>
                            <Badge variant="outline" className={`text-[10px] ${
                              ticket.difficulty === 'easy' ? 'text-green-400 border-green-500/50' :
                              ticket.difficulty === 'medium' ? 'text-yellow-400 border-yellow-500/50' :
                              'text-red-400 border-red-500/50'
                            }`}>
                              {ticket.expectedOutcome}
                            </Badge>
                          </div>
                        </Button>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Output Panel */}
              <Card className="nexus-card">
                <CardHeader>
                  <div className="flex items-center justify-between">
                    <CardTitle className="text-lg flex items-center gap-2">
                      <Activity className="h-5 w-5 text-primary" />
                      Resolution Pipeline
                    </CardTitle>
                    {currentStage && (
                      <Badge variant={currentStage === 'complete' ? 'default' : 'secondary'} className="capitalize">
                        {currentStage.replace('_', ' ')}
                      </Badge>
                    )}
                  </div>
                  {isProcessing && (
                    <Progress value={getStageProgress()} className="h-1 mt-2" />
                  )}
                </CardHeader>
                <CardContent>
                  <div ref={streamRef} className="h-[400px] overflow-y-auto space-y-4 pr-2">
                    <AnimatePresence mode="popLayout">
                      {/* Reasoning Traces */}
                      {streamUpdates.filter(u => u.type === 'reasoning').map((update, i) => (
                        <motion.div
                          key={`reasoning-${i}`}
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          className="flex items-start gap-3 p-3 rounded-lg bg-secondary/30 border border-border/50"
                        >
                          <GitBranch className="h-4 w-4 text-primary mt-0.5 shrink-0" />
                          <div className="text-sm">
                            <span className="text-muted-foreground">
                              {(update.data as { agent_type?: string }).agent_type === 'critic' ? 'Critic' : 'Diagnostic'}:
                            </span>
                            <p className="text-foreground mt-1">{String((update.data as { thought?: string }).thought || '')}</p>
                          </div>
                        </motion.div>
                      ))}

                      {/* Diagnosis */}
                      {diagnosis && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="p-4 rounded-lg bg-primary/10 border border-primary/30"
                        >
                          <div className="flex items-center gap-2 mb-2">
                            <Brain className="h-4 w-4 text-primary" />
                            <span className="font-medium text-primary">Diagnosis Complete</span>
                            <Badge variant="outline" className="ml-auto">
                              {((diagnosis.confidence as number || 0) * 100).toFixed(0)}% confident
                            </Badge>
                          </div>
                          <p className="text-sm">{String(diagnosis.root_cause || '')}</p>
                          <div className="flex gap-2 mt-2">
                            <Badge variant="secondary">{String(diagnosis.category || 'general')}</Badge>
                          </div>
                        </motion.div>
                      )}

                      {/* Escalation Warning */}
                      {escalation && (escalation.escalation_probability as number) >= 0.6 && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="p-4 rounded-lg bg-destructive/10 border border-destructive/30"
                        >
                          <div className="flex items-center gap-2">
                            <AlertTriangle className="h-4 w-4 text-destructive" />
                            <span className="font-medium text-destructive">
                              Escalation Risk: {((escalation.escalation_probability as number) * 100).toFixed(0)}%
                            </span>
                          </div>
                          <p className="text-sm text-muted-foreground mt-1">
                            {String(escalation.recommended_action || '')}
                          </p>
                        </motion.div>
                      )}

                      {/* Resolution */}
                      {resolution && (
                        <motion.div
                          initial={{ opacity: 0 }}
                          animate={{ opacity: 1 }}
                          className="p-4 rounded-lg bg-card border border-border"
                        >
                          <div className="flex items-center gap-2 mb-3">
                            <CheckCircle2 className="h-4 w-4 text-primary" />
                            <span className="font-medium">Resolution</span>
                          </div>
                          <div className="prose prose-sm prose-invert max-w-none">
                            <p className="whitespace-pre-wrap text-sm leading-relaxed">{resolution}</p>
                          </div>
                        </motion.div>
                      )}

                      {/* Error State */}
                      {errorMessage && (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          className="p-4 rounded-lg bg-destructive/10 border border-destructive/30"
                        >
                          <div className="flex items-start gap-3">
                            <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                            <div className="space-y-2">
                              <p className="font-medium text-destructive">Error Processing Ticket</p>
                              <p className="text-sm text-muted-foreground">{errorMessage}</p>
                              {errorMessage.includes('credit card') && (
                                <a 
                                  href="https://vercel.com/~/ai?modal=add-credit-card" 
                                  target="_blank" 
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-2 mt-2 text-sm text-primary hover:underline"
                                >
                                  Add credit card to unlock free AI credits
                                  <ArrowRight className="h-3 w-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        </motion.div>
                      )}

                      {/* Empty State */}
                      {streamUpdates.length === 0 && !isProcessing && !errorMessage && (
                        <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground">
                          <Sparkles className="h-12 w-12 mb-4 opacity-20" />
                          <p className="text-sm">Submit a ticket to see the multi-agent pipeline in action</p>
                        </div>
                      )}
                    </AnimatePresence>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          {/* Insights Tab */}
          <TabsContent value="insights" className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {insights.length > 0 ? insights.map(insight => (
                <Card key={insight.id} className="nexus-card">
                  <CardHeader className="pb-2">
                    <div className="flex items-start justify-between">
                      <Badge variant={
                        insight.insight_type === 'automation_opportunity' ? 'default' :
                        insight.insight_type === 'escalation_pattern' ? 'destructive' :
                        'secondary'
                      } className="text-xs">
                        {insight.insight_type.replace('_', ' ')}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {insight.times_observed}x observed
                      </span>
                    </div>
                    <CardTitle className="text-base mt-2">{insight.title}</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <p className="text-sm text-muted-foreground">{insight.description}</p>
                    <div className="flex items-center gap-2 mt-3">
                      <Badge variant="outline" className="text-xs">
                        {(insight.confidence * 100).toFixed(0)}% confidence
                      </Badge>
                      <Badge variant="outline" className="text-xs capitalize">
                        {insight.potential_impact} impact
                      </Badge>
                    </div>
                  </CardContent>
                </Card>
              )) : (
                <Card className="col-span-full nexus-card">
                  <CardContent className="py-12 text-center">
                    <Lightbulb className="h-12 w-12 mx-auto mb-4 text-muted-foreground/30" />
                    <p className="text-muted-foreground">No insights yet. Process some tickets to generate learning insights.</p>
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>

          {/* Memory Tab */}
          <TabsContent value="memory" className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card className="nexus-card">
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <Database className="h-5 w-5 text-primary" />
                    Episodic Memory Patterns
                  </CardTitle>
                  <CardDescription>
                    Learned resolution strategies from past tickets
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {patterns.length > 0 ? patterns.map(pattern => (
                      <div key={pattern.id} className="p-3 rounded-lg bg-secondary/30 border border-border/50">
                        <div className="flex items-center justify-between mb-2">
                          <span className="font-medium text-sm">{pattern.pattern_signature}</span>
                          <Badge variant="outline" className="text-xs">
                            {pattern.times_used} uses
                          </Badge>
                        </div>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <span>{(pattern.success_rate * 100).toFixed(0)}% success rate</span>
                          <span className="text-muted-foreground/50">|</span>
                          <span>{pattern.keywords?.slice(0, 3).join(', ')}</span>
                        </div>
                      </div>
                    )) : (
                      <div className="text-center py-8 text-muted-foreground">
                        <Brain className="h-8 w-8 mx-auto mb-2 opacity-30" />
                        <p className="text-sm">No patterns learned yet</p>
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              <Card className="nexus-card">
                <CardHeader>
                  <CardTitle className="text-lg flex items-center gap-2">
                    <BarChart3 className="h-5 w-5 text-primary" />
                    System Performance
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Auto-Resolution Rate</span>
                      <span className="font-medium">{((metrics?.auto_resolution_rate || 0) * 100).toFixed(0)}%</span>
                    </div>
                    <Progress value={(metrics?.auto_resolution_rate || 0) * 100} className="h-2" />
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Average Confidence</span>
                      <span className="font-medium">{((metrics?.avg_confidence || 0) * 100).toFixed(0)}%</span>
                    </div>
                    <Progress value={(metrics?.avg_confidence || 0) * 100} className="h-2" />
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between text-sm">
                      <span className="text-muted-foreground">Customer Satisfaction</span>
                      <span className="font-medium">{((metrics?.customer_satisfaction || 0) * 100).toFixed(0)}%</span>
                    </div>
                    <Progress value={(metrics?.customer_satisfaction || 0) * 100} className="h-2" />
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>
        </Tabs>

        {/* Features Section */}
        <div className="mt-16 pt-8 border-t border-border/30">
          <div className="text-center mb-8">
            <h2 className="text-2xl font-bold mb-2">
              <span className="nexus-gradient-text">Hackathon</span> Innovations
            </h2>
            <p className="text-muted-foreground">
              Advanced AI patterns that set NEXUS apart
            </p>
          </div>
          
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <FeatureCard
              icon={<GitBranch className="h-5 w-5" />}
              title="Reflexive Self-Critique"
              description="Agents critique and improve their own diagnoses through 3 iterations"
            />
            <FeatureCard
              icon={<Brain className="h-5 w-5" />}
              title="Episodic Memory"
              description="Learns from past tickets using pattern matching and embeddings"
            />
            <FeatureCard
              icon={<Shield className="h-5 w-5" />}
              title="Predictive Escalation"
              description="Predicts when human intervention is needed BEFORE AI tries"
            />
            <FeatureCard
              icon={<Zap className="h-5 w-5" />}
              title="Real-time Streaming"
              description="Watch agents reason through problems in real-time"
            />
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="border-t border-border/30 mt-16 py-6">
        <div className="container mx-auto px-6">
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-primary" />
              <span>NEXUS AI</span>
            </div>
            <div className="flex items-center gap-4">
              <span>Built with Vercel AI SDK 6</span>
              <span className="text-muted-foreground/50">|</span>
              <span>Supabase</span>
              <span className="text-muted-foreground/50">|</span>
              <span>Next.js 16</span>
            </div>
          </div>
        </div>
      </footer>
    </div>
  )
}

function MetricCard({ 
  icon, 
  label, 
  value, 
  trend, 
  positive 
}: { 
  icon: React.ReactNode
  label: string
  value: string | number
  trend?: string
  positive?: boolean 
}) {
  return (
    <Card className="nexus-card">
      <CardContent className="pt-4">
        <div className="flex items-center gap-2 text-muted-foreground mb-1">
          {icon}
          <span className="text-xs">{label}</span>
        </div>
        <div className="text-2xl font-bold">{value}</div>
        {trend && (
          <div className={`text-xs mt-1 flex items-center gap-1 ${positive ? 'text-primary' : 'text-muted-foreground'}`}>
            {positive && <ArrowRight className="h-3 w-3" />}
            {trend}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function FeatureCard({ 
  icon, 
  title, 
  description 
}: { 
  icon: React.ReactNode
  title: string
  description: string 
}) {
  return (
    <Card className="nexus-card group hover:border-primary/30 transition-colors">
      <CardContent className="pt-6">
        <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center mb-4 group-hover:bg-primary/20 transition-colors">
          <div className="text-primary">{icon}</div>
        </div>
        <h3 className="font-semibold mb-2">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  )
}

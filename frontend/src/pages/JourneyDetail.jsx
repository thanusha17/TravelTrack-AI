import React, { useEffect, useState, useRef } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Plus, Compass, TrendingUp, ShieldAlert, CreditCard, Loader2, AlertCircle, Calendar, MapPin, Tag, Mic, MicOff, Upload, FileImage, Pencil, Trash2, Sparkles, MessageSquare, Send } from 'lucide-react'
import { useAuth } from '../context/AuthContext.jsx'
import api from '../utils/api.js'

// Destination to currency map for automatic currency deduction
const destinationToCurrencyMap = {
  // Cities
  'bangkok': 'THB', 'phuket': 'THB', 'pattaya': 'THB', 'krabi': 'THB', 'chiang mai': 'THB',
  'singapore': 'SGD',
  'tokyo': 'JPY', 'osaka': 'JPY', 'kyoto': 'JPY', 'hiroshima': 'JPY',
  'london': 'GBP', 'manchester': 'GBP', 'edinburgh': 'GBP',
  'paris': 'EUR', 'role': 'EUR', 'berlin': 'EUR', 'barcelona': 'EUR', 'madrid': 'EUR', 'amsterdam': 'EUR', 'munich': 'EUR', 'vienna': 'EUR', 'athens': 'EUR', 'dublin': 'EUR',
  'new york': 'USD', 'los angeles': 'USD', 'san francisco': 'USD', 'chicago': 'USD', 'miami': 'USD', 'las vegas': 'USD',
  'sydney': 'AUD', 'melbourne': 'AUD', 'brisbane': 'AUD',
  'toronto': 'CAD', 'vancouver': 'CAD', 'montreal': 'CAD',
  'mumbai': 'INR', 'delhi': 'INR', 'bangalore': 'INR', 'goa': 'INR',

  // Countries
  'thailand': 'THB',
  'japan': 'JPY',
  'united kingdom': 'GBP', 'uk': 'GBP', 'gb': 'GBP',
  'france': 'EUR', 'italy': 'EUR', 'germany': 'EUR', 'spain': 'EUR', 'netherlands': 'EUR', 'austria': 'EUR', 'greece': 'EUR', 'ireland': 'EUR', 'europe': 'EUR',
  'united states': 'USD', 'usa': 'USD', 'us': 'USD',
  'australia': 'AUD',
  'canada': 'CAD',
  'india': 'INR'
}

function detectCurrencies(destinationsStr, homeCurrency = 'INR') {
  const dests = destinationsStr.toLowerCase();
  const currencies = new Set();

  for (const [key, value] of Object.entries(destinationToCurrencyMap)) {
    if (dests.includes(key)) {
      currencies.add(value);
    }
  }

  if (currencies.size === 0) {
    currencies.add(homeCurrency);
  }

  return Array.from(currencies);
}

export default function JourneyDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()

  const [journey, setJourney] = useState(null)
  const [expenses, setExpenses] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  // Budget pacing state
  const [pacingData, setPacingData] = useState(null)
  const [pacingLoading, setPacingLoading] = useState(true)
  const [pacingError, setPacingError] = useState(null)

  // Edit journey state
  const [isJourneyModalOpen, setIsJourneyModalOpen] = useState(false)
  const [journeyEditForm, setJourneyEditForm] = useState({
    title: '',
    destinations: '',
    total_budget: '',
    start_date: '',
    end_date: ''
  })
  const [editJourneySubmitting, setEditJourneySubmitting] = useState(false)
  const [editJourneyError, setEditJourneyError] = useState(null)

  const handleOpenJourneyEdit = () => {
    setJourneyEditForm({
      title: journey.title,
      destinations: journey.destinations.join(', '),
      total_budget: journey.total_budget.toString(),
      start_date: journey.start_date ? journey.start_date.split('T')[0] : '',
      end_date: journey.end_date ? journey.end_date.split('T')[0] : ''
    })
    setEditJourneyError(null)
    setIsJourneyModalOpen(true)
  }

  const handleEditJourneySubmit = async (e) => {
    e.preventDefault()
    setEditJourneySubmitting(true)
    setEditJourneyError(null)
    try {
      const destList = journeyEditForm.destinations
        .split(',')
        .map((d) => d.trim())
        .filter((d) => d.length > 0)

      const payload = {
        title: journeyEditForm.title,
        destinations: destList,
        currencies: journey.currencies,
        total_budget: parseFloat(journeyEditForm.total_budget),
        start_date: new Date(journeyEditForm.start_date).toISOString(),
        end_date: new Date(journeyEditForm.end_date).toISOString()
      }

      await api.put(`/api/journeys/${id}`, payload)
      setIsJourneyModalOpen(false)
      fetchData()
      fetchPacingData()
    } catch (err) {
      console.error('Error updating journey:', err)
      setEditJourneyError(err.message || 'Failed to update journey details.')
    } finally {
      setEditJourneySubmitting(false)
    }
  }

  // Expense modal state
  const todayStr = new Date().toISOString().split('T')[0]
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [activeTab, setActiveTab] = useState('text') // text | receipt | manual

  // Voice & Text parsing state
  const [nlText, setNlText] = useState('')
  const [isListening, setIsListening] = useState(false)
  const [recognition, setRecognition] = useState(null)

  // Receipt upload state
  const [receiptFile, setReceiptFile] = useState(null)
  const [receiptPreview, setReceiptPreview] = useState(null)

  // Camera integration state
  const [isCameraActive, setIsCameraActive] = useState(false)
  const [cameraStream, setCameraStream] = useState(null)
  const videoRef = useRef(null)

  const [editingExpenseId, setEditingExpenseId] = useState(null)

  // Chatbot State
  const [isChatOpen, setIsChatOpen] = useState(false)
  const [chatInput, setChatInput] = useState('')
  const [chatMessages, setChatMessages] = useState([
    {
      role: 'model',
      content: "Hello! I'm your AI Scam Consultant. Are you negotiating a price or looking at a deal? Tell me the details, city, and cost, and I will check it for you!"
    }
  ])
  const [chatSending, setChatSending] = useState(false)
  const [chatError, setChatError] = useState(null)
  const chatEndRef = useRef(null)

  // Auto scroll chat to bottom
  useEffect(() => {
    if (chatEndRef.current) {
      chatEndRef.current.scrollIntoView({ behavior: 'smooth' })
    }
  }, [chatMessages, isChatOpen])

  const handleSendChatMessage = async (e) => {
    e.preventDefault()
    if (!chatInput.trim() || chatSending) return

    const userMsg = { role: 'user', content: chatInput }
    setChatMessages((prev) => [...prev, userMsg])
    setChatInput('')
    setChatSending(true)
    setChatError(null)

    // Prepare API history format (exclude the welcome message to keep prompt focused)
    const apiHistory = chatMessages.slice(1).map(m => ({
      role: m.role,
      content: m.content
    }))

    try {
      const res = await api.post(`/api/journeys/${id}/scam-chat`, {
        message: userMsg.content,
        history: apiHistory
      })
      const reply = res.data.reply
      setChatMessages((prev) => [...prev, { role: 'model', content: reply }])
    } catch (err) {
      console.error("Error sending chat message:", err)
      setChatError(err.message || "Failed to send message. Please try again.")
    } finally {
      setChatSending(false)
    }
  }


  const [newExpense, setNewExpense] = useState({
    amount_local: '',
    currency_local: '',
    category: 'Food',
    description: '',
    created_at: todayStr
  })
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState(null)

  // Initialize Speech Recognition on component mount
  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition
    if (SpeechRecognition) {
      const rec = new SpeechRecognition()
      rec.continuous = false
      rec.interimResults = false
      rec.lang = 'en-US'

      rec.onstart = () => {
        setIsListening(true)
      }

      rec.onend = () => {
        setIsListening(false)
      }

      rec.onresult = (event) => {
        const transcript = event.results[0][0].transcript
        setNlText(transcript)
      }

      rec.onerror = (event) => {
        console.error('Speech recognition error:', event.error)
        setIsListening(false)
        setSubmitError(`Speech recognition error: ${event.error}`)
      }

      setRecognition(rec)
    }
  }, [])

  const toggleListening = () => {
    if (!recognition) {
      alert('Speech recognition is not supported in this browser. Please use Chrome or Edge.')
      return
    }
    if (isListening) {
      recognition.stop()
    } else {
      setSubmitError(null)
      recognition.start()
    }
  }

  const fetchData = async () => {
    try {
      setLoading(true)
      const [journeyRes, expensesRes] = await Promise.all([
        api.get(`/api/journeys/${id}`),
        api.get(`/api/expenses?journey_id=${id}`)
      ])

      setJourney(journeyRes.data)
      setExpenses(expensesRes.data || [])
      setError(null)

      // Set default currency if not set
      if (journeyRes.data && journeyRes.data.currencies && journeyRes.data.currencies.length > 0) {
        setNewExpense((prev) => ({
          ...prev,
          currency_local: journeyRes.data.currencies[0]
        }))
      }
    } catch (err) {
      console.error('Error fetching journey data:', err)
      setError(err.message || 'Failed to load journey details.')
    } finally {
      setLoading(false)
    }
  }

  const fetchPacingData = async () => {
    try {
      setPacingLoading(true)
      setPacingError(null)
      const res = await api.get(`/api/journeys/${id}/pace`)
      setPacingData(res.data)
    } catch (err) {
      console.error('Error fetching pacing data:', err)
      setPacingError(err.message || 'Failed to load pacing metrics.')
    } finally {
      setPacingLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
    fetchPacingData()
  }, [id])

  const handleCreateExpense = async (e) => {
    e.preventDefault()
    setSubmitting(true)
    setSubmitError(null)

    try {
      const payload = {
        amount_local: parseFloat(newExpense.amount_local),
        currency_local: newExpense.currency_local,
        category: newExpense.category,
        description: newExpense.description,
        created_at: newExpense.created_at ? new Date(newExpense.created_at).toISOString() : null
      }

      if (editingExpenseId) {
        // PUT edit request
        await api.put(`/api/expenses/${editingExpenseId}`, payload)
      } else {
        // POST create request
        await api.post('/api/expenses', {
          journey_id: id,
          ...payload
        })
      }

      // Reset local fields, keep currency and category, close modal, reload
      setNewExpense((prev) => ({
        ...prev,
        amount_local: '',
        description: '',
        created_at: todayStr
      }))
      setEditingExpenseId(null)
      setIsModalOpen(false)
      fetchData()
      fetchPacingData()
    } catch (err) {
      console.error('Error saving expense:', err)
      setSubmitError(err.message || 'Failed to save expense.')
    } finally {
      setSubmitting(false)
    }
  }

  const startCamera = async () => {
    setSubmitError(null)
    setReceiptPreview(null)
    setReceiptFile(null)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }
      })
      setCameraStream(stream)
      setIsCameraActive(true)
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream
        }
      }, 100)
    } catch (err) {
      console.error('Camera access error:', err)
      setSubmitError('Failed to access camera. Please check permissions or upload an image instead.')
    }
  }

  const stopCamera = () => {
    if (cameraStream) {
      cameraStream.getTracks().forEach((track) => track.stop())
      setCameraStream(null)
    }
    setIsCameraActive(false)
  }

  const capturePhoto = () => {
    if (videoRef.current) {
      const video = videoRef.current
      const canvas = document.createElement('canvas')
      canvas.width = video.videoWidth
      canvas.height = video.videoHeight

      const ctx = canvas.getContext('2d')
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

      const dataUrl = canvas.toDataURL('image/jpeg')
      setReceiptPreview(dataUrl)

      fetch(dataUrl)
        .then((res) => res.blob())
        .then((blob) => {
          const file = new File([blob], 'captured_receipt.jpg', { type: 'image/jpeg' })
          setReceiptFile(file)
        })

      stopCamera()
    }
  }

  const handleCloseModal = () => {
    setIsModalOpen(false)
    setReceiptFile(null)
    setReceiptPreview(null)
    setNlText('')
    setEditingExpenseId(null)
    stopCamera()
  }

  const handleStartEdit = (exp) => {
    setEditingExpenseId(exp.id)
    setNewExpense({
      amount_local: exp.amount_local,
      currency_local: exp.currency_local,
      category: exp.category,
      description: exp.description,
      created_at: exp.created_at ? exp.created_at.split('T')[0] : todayStr
    })
    setActiveTab('manual')
    setIsModalOpen(true)
  }


  const handleDeleteExpense = async (expenseId) => {
    if (window.confirm('Are you sure you want to delete this expense?')) {
      try {
        await api.delete(`/api/expenses/${expenseId}`)
        fetchData()
        fetchPacingData()
      } catch (err) {
        console.error('Error deleting expense:', err)
        alert(err.message || 'Failed to delete expense.')
      }
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b0f19] flex items-center justify-center text-white">
        <div className="text-center">
          <Loader2 className="w-8 h-8 border-4 text-brand-500 animate-spin mx-auto mb-4" />
          <p className="text-gray-400 text-sm">Loading journey details...</p>
        </div>
      </div>
    )
  }

  if (error || !journey) {
    return (
      <div className="min-h-screen bg-[#0b0f19] flex items-center justify-center text-white p-6">
        <div className="glass border-red-500/20 rounded-xl p-8 text-center max-w-md mx-auto">
          <AlertCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
          <h3 className="text-lg font-bold text-white mb-2">Error Loading Trip</h3>
          <p className="text-gray-400 text-sm mb-6">{error || 'Trip details not found.'}</p>
          <button
            onClick={() => navigate('/journeys')}
            className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded-lg font-medium text-sm transition-all"
          >
            Go Back
          </button>
        </div>
      </div>
    )
  }

  // Calculate pacing statistics
  const totalSpent = expenses.reduce((sum, exp) => sum + exp.amount_home, 0)
  const progressPct = Math.min((totalSpent / journey.total_budget) * 100, 100)
  const remainingBudget = journey.total_budget - totalSpent

  const categoryColors = {
    Food: 'bg-orange-500/10 text-orange-400 border border-orange-500/25',
    Stay: 'bg-blue-500/10 text-blue-400 border border-blue-500/25',
    Transport: 'bg-cyan-500/10 text-cyan-400 border border-cyan-500/25',
    Shopping: 'bg-purple-500/10 text-purple-400 border border-purple-500/25',
    Activities: 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/25',
    Misc: 'bg-gray-500/10 text-gray-400 border border-gray-500/25',
  }



  return (
    <div className="min-h-screen bg-[#0b0f19] text-[#f3f4f6] p-6 lg:p-10 relative overflow-hidden">
      <div className="absolute top-[-20%] left-[-20%] w-[50%] h-[50%] bg-[#5275ff]/5 rounded-full blur-[120px] pointer-events-none"></div>

      <div className="max-w-6xl mx-auto z-10 relative">
        {/* Back and Title Header */}
        <button
          onClick={() => navigate('/journeys')}
          className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors mb-6 text-sm group cursor-pointer"
        >
          <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
          <span>Back to Journeys</span>
        </button>

        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 mb-8">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <h1 className="text-3xl font-extrabold tracking-tight text-white">{journey.title}</h1>
              <button
                onClick={handleOpenJourneyEdit}
                className="p-1.5 text-gray-400 hover:text-white hover:bg-gray-800/50 rounded-lg transition-colors cursor-pointer"
                title="Edit journey details"
              >
                <Pencil size={16} />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm text-gray-400">
              <span className="bg-brand-500/10 text-brand-400 border border-brand-500/20 px-2.5 py-0.5 rounded text-xs font-semibold flex items-center gap-1.5">
                <MapPin size={12} />
                <span>{journey.destinations.join(' → ')}</span>
              </span>
              <span>•</span>
              <span>Currencies: {journey.currencies.join(', ')}</span>
            </div>
          </div>

          <div className="flex gap-3">
            <button
              type="button"
              onClick={() => navigate(`/journeys/${id}/analytics`)}
              className="px-4 py-2.5 bg-gray-900 hover:bg-gray-850 border border-gray-800 text-gray-300 font-medium rounded-lg flex items-center gap-2 shadow active:scale-[0.98] transition-all cursor-pointer font-semibold"
            >
              <TrendingUp size={18} className="text-brand-400" />
              <span>View Analytics</span>
            </button>
            <button
              onClick={() => setIsModalOpen(true)}
              className="px-4 py-2.5 bg-brand-500 hover:bg-brand-600 text-white font-medium rounded-lg flex items-center gap-2 shadow-lg shadow-brand-500/20 active:scale-[0.98] transition-all cursor-pointer font-semibold"
            >
              <Plus size={18} />
              <span>Log Expense</span>
            </button>
          </div>
        </div>

        {/* Budget Progress Card */}
        <div className="glass rounded-xl p-6 mb-8 border border-gray-850">
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 mb-6">
            <div>
              <p className="text-gray-400 text-sm">Budget Trajectory</p>
              <div className="flex items-baseline gap-2 mt-1">
                <span className="text-3.5xl font-extrabold text-white">INR {totalSpent.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                <span className="text-gray-500">spent of INR {journey.total_budget.toLocaleString()}</span>
              </div>
            </div>

            <div className="w-full md:w-auto flex gap-4 text-sm">
              <div className="px-4 py-2.5 bg-gray-900/60 border border-gray-800 rounded-lg flex-1 md:flex-none">
                <p className="text-gray-500 text-2xs uppercase font-semibold">Spent</p>
                <p className="text-base font-bold text-white mt-0.5">{progressPct.toFixed(1)}%</p>
              </div>
              <div className="px-4 py-2.5 bg-gray-900/60 border border-gray-800 rounded-lg flex-1 md:flex-none">
                <p className="text-gray-500 text-2xs uppercase font-semibold">Remaining</p>
                <p className={`text-base font-bold mt-0.5 ${remainingBudget >= 0 ? 'text-green-400' : 'text-red-400'}`}>
                  INR {remainingBudget.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                </p>
              </div>
            </div>
          </div>

          {/* Progress bar */}
          <div className="w-full h-3 bg-gray-800 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${remainingBudget >= 0 ? 'bg-gradient-to-r from-brand-500 to-indigo-500' : 'bg-gradient-to-r from-red-500 to-rose-600'}`}
              style={{ width: `${progressPct}%` }}
            ></div>
          </div>
        </div>

        {/* Pacing Engine Widget */}
        {pacingLoading ? (
          <div className="glass rounded-xl p-6 mb-8 border border-gray-800/40 animate-pulse relative overflow-hidden">
            <div className="flex flex-col lg:flex-row justify-between gap-6">
              <div className="flex-1 space-y-4">
                <div className="flex items-center gap-3">
                  <div className="h-6 w-32 bg-gray-800 rounded"></div>
                  <div className="h-6 w-24 bg-gray-800 rounded-full"></div>
                </div>
                <div className="h-16 bg-gray-900/40 border border-gray-800/40 rounded-lg"></div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-row gap-4 items-center min-w-max">
                <div className="h-16 w-24 bg-gray-900/60 border border-gray-850 rounded-lg"></div>
                <div className="h-16 w-24 bg-gray-900/60 border border-gray-850 rounded-lg"></div>
                <div className="h-16 w-32 bg-gray-900/60 border border-gray-850 rounded-lg"></div>
              </div>
            </div>
          </div>
        ) : pacingError ? (
          <div className="glass rounded-xl p-6 mb-8 border border-red-500/20 bg-red-500/5 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-red-400 mt-0.5" />
            <div>
              <h4 className="text-sm font-bold text-white">Could not load Splurge Advisor</h4>
              <p className="text-xs text-gray-400 mt-1">{pacingError}</p>
            </div>
          </div>
        ) : pacingData ? (
          <div className="relative overflow-hidden glass rounded-xl p-6 mb-8 border border-gray-800 hover:border-gray-700/60 transition-all duration-300 group hover:shadow-[0_0_20px_rgba(82,117,255,0.05)]">
            {/* Subtle glow background */}
            <div className="absolute top-0 right-0 w-32 h-32 bg-brand-500/5 rounded-full blur-2xl pointer-events-none group-hover:bg-brand-500/10 transition-colors duration-300"></div>

            <div className="flex flex-col lg:flex-row justify-between gap-6 relative z-10">
              <div className="flex-1 space-y-4">
                {/* Header and status badge */}
                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-brand-400 animate-pulse" />
                    <h3 className="text-lg font-bold text-white tracking-tight">Splurge Advisor</h3>
                  </div>

                  {pacingData.status === 'under_budget' && (
                    <span className="px-3 py-1 text-xs font-bold rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 shadow-[0_0_10px_rgba(16,185,129,0.15)] uppercase tracking-wider">
                      Under Budget
                    </span>
                  )}
                  {pacingData.status === 'on_track' && (
                    <span className="px-3 py-1 text-xs font-bold rounded-full bg-amber-500/10 text-amber-400 border border-amber-500/20 shadow-[0_0_10px_rgba(245,158,11,0.15)] uppercase tracking-wider">
                      On Track
                    </span>
                  )}
                  {pacingData.status === 'over_budget' && (
                    <span className="px-3 py-1 text-xs font-bold rounded-full bg-red-500/10 text-rose-400 border border-red-500/20 shadow-[0_0_10px_rgba(239,68,68,0.15)] uppercase tracking-wider">
                      Over Budget
                    </span>
                  )}
                </div>

                {/* Advisor feedback message */}
                <p className="text-gray-300 text-sm leading-relaxed max-w-2xl font-medium bg-gray-900/40 p-4 rounded-lg border border-gray-800/40 shadow-inner italic">
                  "{pacingData.advisory_message}"
                </p>
              </div>

              {/* Metrics breakdown */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:flex lg:flex-row items-center gap-4 min-w-max lg:self-center">
                <div className="px-4 py-3 bg-gray-900/60 border border-gray-800 rounded-lg text-center hover:bg-gray-900/80 transition-colors duration-200 lg:w-32">
                  <p className="text-gray-550 text-[10px] uppercase font-semibold tracking-wider">Days Elapsed</p>
                  <p className="text-lg font-bold text-white mt-1">{pacingData.days_elapsed}</p>
                </div>

                <div className="px-4 py-3 bg-gray-900/60 border border-gray-800 rounded-lg text-center hover:bg-gray-900/80 transition-colors duration-200 lg:w-32">
                  <p className="text-gray-550 text-[10px] uppercase font-semibold tracking-wider">Days Left</p>
                  <p className="text-lg font-bold text-white mt-1">{pacingData.days_remaining}</p>
                </div>

                <div className="px-4 py-3 bg-gray-900/60 border border-gray-800 rounded-lg text-center hover:bg-gray-900/80 transition-colors duration-200 col-span-2 sm:col-span-1 lg:w-44">
                  <p className="text-gray-550 text-[10px] uppercase font-semibold tracking-wider">Projected Exhaustion</p>
                  <p className={`text-base font-bold mt-1 ${pacingData.projected_exhaustion_date === 'Never' ? 'text-emerald-400' :
                      pacingData.projected_exhaustion_date === 'N/A' ? 'text-gray-400' : 'text-rose-400'
                    }`}>
                    {pacingData.projected_exhaustion_date}
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : null}



        {/* Expenses List Section */}
        <div className="glass rounded-xl p-6 border border-gray-850 mb-8">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-xl font-bold text-white">Logged Expenses ({expenses.length})</h2>
          </div>

          {expenses.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <CreditCard className="w-10 h-10 text-gray-600 mx-auto mb-3" />
              <p className="text-sm">No expenses logged yet for this journey.</p>
              <button
                onClick={() => setIsModalOpen(true)}
                className="mt-4 px-3 py-1.5 text-xs text-brand-400 hover:text-white border border-brand-500/20 hover:bg-brand-500/10 rounded-lg transition-colors cursor-pointer"
              >
                Log First Expense
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-800 text-gray-400 text-xs uppercase font-semibold">
                    <th className="py-3 px-4">Description</th>
                    <th className="py-3 px-4">Category</th>
                    <th className="py-3 px-4">Date</th>
                    <th className="py-3 px-4 text-right">Local Amount</th>
                    <th className="py-3 px-4 text-right">Home Amount</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-850 text-sm">
                  {expenses.map((exp) => {
                    const formattedDate = new Date(exp.created_at).toLocaleDateString(undefined, {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric'
                    })

                    return (
                      <tr key={exp.id} className="hover:bg-gray-900/30 transition-colors">
                        <td className="py-4 px-4">
                          <div className="flex flex-col gap-1">
                            <div className="flex items-center gap-2 font-medium text-white">
                              <span>{exp.description}</span>
                              {exp.is_scam_flag && (
                                <span 
                                  className="inline-flex items-center gap-1 text-red-400 bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider cursor-help" 
                                  title={exp.scam_reason || "Potential scam or pricing anomaly detected"}
                                >
                                  <ShieldAlert size={12} className="animate-pulse" />
                                  <span>Scam Alert</span>
                                </span>
                              )}
                            </div>
                            {exp.is_scam_flag && exp.scam_reason && (
                              <span className="text-2xs text-rose-400 font-medium italic max-w-sm leading-snug">
                                {exp.scam_reason}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-4 px-4">
                          <span className={`px-2 py-0.5 rounded text-2xs font-semibold uppercase ${categoryColors[exp.category] || categoryColors.Misc}`}>
                            {exp.category}
                          </span>
                        </td>
                        <td className="py-4 px-4 text-gray-400">{formattedDate}</td>
                        <td className="py-4 px-4 text-right text-white font-mono font-semibold">
                          {exp.amount_local.toLocaleString(undefined, { minimumFractionDigits: 2 })} {exp.currency_local}
                        </td>
                        <td className="py-4 px-4 text-right text-gray-300 font-mono">
                          INR {exp.amount_home.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </td>
                        <td className="py-4 px-4 text-right">
                          <div className="flex justify-end gap-3">
                            <button
                              type="button"
                              onClick={() => handleStartEdit(exp)}
                              className="p-1 text-gray-500 hover:text-white hover:bg-gray-800/50 rounded transition-colors cursor-pointer"
                              title="Edit expense"
                            >
                              <Pencil size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(exp.id)}
                              className="p-1 text-red-500/70 hover:text-red-400 hover:bg-red-950/20 rounded transition-colors cursor-pointer"
                              title="Delete expense"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Feature Grid placeholders for future implementation */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="glass rounded-xl p-5 border border-gray-850 flex items-start gap-4">
            <div className="p-3 bg-brand-500/10 text-brand-400 rounded-lg">
              <TrendingUp size={22} />
            </div>
            <div>
              <h4 className="text-base font-bold text-white mb-1">Budget Pacing Engine</h4>
              <p className="text-gray-400 text-xs leading-relaxed">Evaluating burn rate trajectories to calculate exhaustion timelines. Status: Active.</p>
            </div>
          </div>

          <div className="glass rounded-xl p-5 border border-gray-850 flex items-start gap-4 hover:border-gray-800 transition-colors">
            <div className={`p-3 rounded-lg ${expenses.some(e => e.is_scam_flag) ? 'bg-red-500/10 text-red-400 animate-pulse' : 'bg-emerald-500/10 text-emerald-400'}`}>
              <ShieldAlert size={22} />
            </div>
            <div>
              <h4 className="text-base font-bold text-white mb-1">Scam Meter</h4>
              {expenses.some(e => e.is_scam_flag) ? (
                <p className="text-rose-400 text-xs font-semibold leading-relaxed animate-pulse">
                  Warning: {expenses.filter(e => e.is_scam_flag).length} expense(s) flagged for potential overpricing.
                </p>
              ) : (
                <p className="text-gray-400 text-xs leading-relaxed">
                  All logged expenses align with regional cost benchmarks. Safe travel spending!
                </p>
              )}
            </div>
          </div>

          <div className="glass rounded-xl p-5 border border-gray-850 flex items-start gap-4">
            <div className="p-3 bg-indigo-500/10 text-indigo-400 rounded-lg">
              <Compass size={22} />
            </div>
            <div>
              <h4 className="text-base font-bold text-white mb-1">VAT Rules RAG</h4>
              <p className="text-gray-400 text-xs leading-relaxed">Semantic document lookup context engine for local tax guides. Active in Phase 3.</p>
            </div>
          </div>
        </div>
      </div>

      {/* Modern Glassmorphic Log Expense Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fadeIn">
          <div className="glass border border-gray-800 rounded-2xl w-full max-w-lg p-6 relative overflow-hidden shadow-2xl">
            {/* Top Glow Decor */}
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-brand-500 to-indigo-500"></div>

            <div className="flex justify-between items-center mb-5">
              <h2 className="text-xl font-bold text-white">Log Travel Expense</h2>
              <button
                onClick={handleCloseModal}
                className="text-gray-400 hover:text-white transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Tabs navigation */}
            <div className="flex border-b border-gray-800 mb-6 text-sm">
              <button
                type="button"
                onClick={() => { setActiveTab('text'); setSubmitError(null); }}
                className={`flex-1 pb-3 text-center font-medium transition-colors cursor-pointer ${activeTab === 'text' ? 'text-brand-400 border-b-2 border-brand-500 font-semibold' : 'text-gray-400 hover:text-white'}`}
              >
                🎙️ AI Voice/Text
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('receipt'); setSubmitError(null); }}
                className={`flex-1 pb-3 text-center font-medium transition-colors cursor-pointer ${activeTab === 'receipt' ? 'text-brand-400 border-b-2 border-brand-500 font-semibold' : 'text-gray-400 hover:text-white'}`}
              >
                📄 Scan Receipt
              </button>
              <button
                type="button"
                onClick={() => { setActiveTab('manual'); setSubmitError(null); }}
                className={`flex-1 pb-3 text-center font-medium transition-colors cursor-pointer ${activeTab === 'manual' ? 'text-brand-400 border-b-2 border-brand-500 font-semibold' : 'text-gray-400 hover:text-white'}`}
              >
                ✍️ Manual Entry
              </button>
            </div>

            {submitError && (
              <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-3 rounded-lg text-sm mb-4 flex items-start gap-2 animate-shake">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            {/* Tab CONTENT 1: AI Voice/Text input */}
            {activeTab === 'text' && (
              <div className="space-y-4">
                <p className="text-gray-400 text-xs leading-normal">
                  Describe what you spent in plain English. Click the mic to speak, or type manually, then click **Parse with AI**.
                </p>
                <div className="relative">
                  <textarea
                    placeholder="e.g. Spent 450 THB on taxi ride yesterday"
                    value={nlText}
                    onChange={(e) => setNlText(e.target.value)}
                    className="w-full bg-gray-950/60 border border-gray-800 rounded-lg p-3 text-white focus:outline-none focus:border-brand-500 text-sm placeholder:text-gray-600 transition-colors min-h-[100px] pr-12 resize-none"
                  />
                  <button
                    type="button"
                    onClick={toggleListening}
                    className={`absolute right-3 bottom-3.5 p-2 rounded-full transition-all cursor-pointer ${isListening ? 'bg-red-500/20 text-red-400 border border-red-500/30 animate-pulse' : 'bg-gray-900 border border-gray-800 text-gray-400 hover:text-white'}`}
                    title={isListening ? "Stop listening" : "Start voice recognition"}
                  >
                    {isListening ? <MicOff size={16} /> : <Mic size={16} />}
                  </button>
                </div>
                {isListening && (
                  <p className="text-2xs text-red-400 animate-pulse font-semibold mt-1">🎙️ Recording... Speak your expense description and amount.</p>
                )}

                <div className="flex justify-end pt-4">
                  <button
                    type="button"
                    onClick={async () => {
                      if (!nlText.trim()) return
                      setSubmitting(true)
                      setSubmitError(null)
                      try {
                        const res = await api.post('/api/expenses/parse-text', { text: nlText })
                        const parsed = res.data

                        setNewExpense((prev) => ({
                          ...prev,
                          amount_local: parsed.amount_local || '',
                          currency_local: parsed.currency_local || prev.currency_local,
                          category: parsed.category || 'Misc',
                          description: parsed.description || '',
                          created_at: parsed.created_at ? parsed.created_at.split('T')[0] : prev.created_at
                        }))

                        setActiveTab('manual')
                      } catch (err) {
                        setSubmitError(err.message || 'AI could not interpret the text. Please rephrase.')
                      } finally {
                        setSubmitting(false)
                      }
                    }}
                    disabled={submitting || !nlText.trim()}
                    className="px-4 py-2 bg-brand-500 hover:bg-brand-600 disabled:bg-brand-700 text-white font-medium rounded-lg text-sm transition-all flex items-center gap-2 cursor-pointer font-semibold shadow-lg shadow-brand-500/20"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Parse with AI</span>
                  </button>
                </div>
              </div>
            )}

            {/* Tab CONTENT 2: Scan Receipt Image upload & Camera */}
            {activeTab === 'receipt' && (
              <div className="space-y-4">
                <p className="text-gray-400 text-xs">
                  Upload a receipt image or capture a fresh photo using your device camera. Gemini will extract detail totals.
                </p>

                {isCameraActive ? (
                  <div className="relative rounded-xl overflow-hidden bg-black border border-gray-800 flex flex-col items-center p-1">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      className="w-full max-h-64 object-cover rounded-lg"
                    />
                    <div className="flex justify-center gap-4 my-3 w-full">
                      <button
                        type="button"
                        onClick={capturePhoto}
                        className="px-4 py-2 bg-brand-500 hover:bg-brand-600 text-white text-xs font-semibold rounded-lg shadow cursor-pointer transition-colors"
                      >
                        📸 Take Snapshot
                      </button>
                      <button
                        type="button"
                        onClick={stopCamera}
                        className="px-4 py-2 bg-gray-850 hover:bg-gray-800 text-gray-300 text-xs font-semibold rounded-lg cursor-pointer transition-colors"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="border-2 border-dashed border-gray-800 hover:border-brand-500/40 rounded-xl p-6 text-center transition-colors relative cursor-pointer group">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => {
                          const file = e.target.files[0]
                          if (file) {
                            setReceiptFile(file)
                            const reader = new FileReader()
                            reader.onloadend = () => {
                              setReceiptPreview(reader.result)
                            }
                            reader.readAsDataURL(file)
                          }
                        }}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                      {receiptPreview ? (
                        <div className="flex flex-col items-center justify-center">
                          <img src={receiptPreview} alt="Receipt Preview" className="max-h-40 object-contain rounded mb-3 border border-gray-800" />
                          <p className="text-xs text-gray-400 truncate max-w-xs">{receiptFile?.name || 'captured_receipt.jpg'}</p>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center justify-center">
                          <Upload size={32} className="text-gray-500 group-hover:text-brand-400 transition-colors mb-2" />
                          <p className="text-sm text-gray-300 font-medium">Select or drag bill photo</p>
                          <p className="text-xs text-gray-600 mt-1">Supports JPEG, JPG, PNG</p>
                        </div>
                      )}
                    </div>

                    {!receiptPreview && (
                      <button
                        type="button"
                        onClick={startCamera}
                        className="w-full py-2.5 bg-gray-900 hover:bg-gray-850 border border-gray-800 text-gray-300 font-semibold text-xs rounded-lg flex items-center justify-center gap-2 cursor-pointer transition-colors"
                      >
                        📷 Open Camera Stream
                      </button>
                    )}
                  </div>
                )}

                <div className="flex justify-between items-center pt-4">
                  {receiptPreview && (
                    <button
                      type="button"
                      onClick={() => {
                        setReceiptFile(null)
                        setReceiptPreview(null)
                      }}
                      className="text-xs text-red-400 hover:text-red-300 underline cursor-pointer"
                    >
                      Clear & Retake
                    </button>
                  )}
                  <div className="flex-grow"></div>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!receiptFile) return
                      setSubmitting(true)
                      setSubmitError(null)

                      const formData = new FormData()
                      formData.append('file', receiptFile)

                      try {
                        const res = await api.post('/api/expenses/parse-receipt', formData, {
                          headers: {
                            'Content-Type': 'multipart/form-data'
                          }
                        })
                        const parsed = res.data

                        setNewExpense((prev) => ({
                          ...prev,
                          amount_local: parsed.amount_local || '',
                          currency_local: parsed.currency_local || prev.currency_local,
                          category: parsed.category || 'Misc',
                          description: parsed.description || '',
                          created_at: parsed.created_at ? parsed.created_at.split('T')[0] : prev.created_at
                        }))

                        setActiveTab('manual')
                      } catch (err) {
                        setSubmitError(err.message || 'Failed to parse receipt image. Ensure it is clear and try again.')
                      } finally {
                        setSubmitting(false)
                      }
                    }}
                    disabled={submitting || !receiptFile || isCameraActive}
                    className="px-4 py-2 bg-brand-500 hover:bg-brand-600 disabled:bg-brand-700 text-white font-medium rounded-lg text-sm transition-all flex items-center gap-2 cursor-pointer font-semibold shadow-lg shadow-brand-500/20"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>Scan Receipt</span>
                  </button>
                </div>
              </div>
            )}


            {/* Tab CONTENT 3: Standard Manual Entry Form */}
            {activeTab === 'manual' && (
              <form onSubmit={handleCreateExpense} className="space-y-4">
                <div className="grid grid-cols-3 gap-4">
                  <div className="col-span-2">
                    <label className="block text-gray-400 text-xs font-semibold uppercase mb-1">Amount</label>
                    <input
                      type="number"
                      step="0.01"
                      required
                      min="0.01"
                      placeholder="0.00"
                      value={newExpense.amount_local}
                      onChange={(e) => setNewExpense({ ...newExpense, amount_local: e.target.value })}
                      className="w-full bg-gray-950/60 border border-gray-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-brand-500 text-sm placeholder:text-gray-600 transition-colors"
                    />
                  </div>
                  <div>
                    <label className="block text-gray-400 text-xs font-semibold uppercase mb-1">Currency</label>
                    <select
                      value={newExpense.currency_local}
                      onChange={(e) => setNewExpense({ ...newExpense, currency_local: e.target.value })}
                      className="w-full bg-gray-950/60 border border-gray-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-brand-500 text-sm transition-colors cursor-pointer font-medium"
                    >
                      {journey.currencies.map((curr) => (
                        <option key={curr} value={curr}>{curr}</option>
                      ))}
                      {!journey.currencies.includes(user?.home_currency || 'INR') && (
                        <option value={user?.home_currency || 'INR'}>{user?.home_currency || 'INR'}</option>
                      )}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-gray-400 text-xs font-semibold uppercase mb-1">Category</label>
                    <select
                      value={newExpense.category}
                      onChange={(e) => setNewExpense({ ...newExpense, category: e.target.value })}
                      className="w-full bg-gray-950/60 border border-gray-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-brand-500 text-sm transition-colors cursor-pointer"
                    >
                      <option value="Food">Food</option>
                      <option value="Stay">Stay</option>
                      <option value="Transport">Transport</option>
                      <option value="Shopping">Shopping</option>
                      <option value="Activities">Activities</option>
                      <option value="Misc">Misc</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-gray-400 text-xs font-semibold uppercase mb-1">Expense Date</label>
                    <input
                      type="date"
                      required
                      value={newExpense.created_at}
                      onChange={(e) => setNewExpense({ ...newExpense, created_at: e.target.value })}
                      className="w-full bg-gray-950/60 border border-gray-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-brand-500 text-sm transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-gray-400 text-xs font-semibold uppercase mb-1">Description</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Taxi to hotel, Lunch at market"
                    value={newExpense.description}
                    onChange={(e) => setNewExpense({ ...newExpense, description: e.target.value })}
                    className="w-full bg-gray-950/60 border border-gray-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-brand-500 text-sm placeholder:text-gray-600 transition-colors"
                  />
                </div>

                <div className="flex gap-3 justify-end pt-4 border-t border-gray-800/60 mt-6">
                  <button
                    type="button"
                    onClick={() => {
                      setIsModalOpen(false)
                      setReceiptFile(null)
                      setReceiptPreview(null)
                      setNlText('')
                    }}
                    className="px-4 py-2 border border-gray-850 hover:bg-gray-800 hover:border-gray-700 text-gray-400 font-medium rounded-lg text-sm transition-all cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 bg-brand-500 hover:bg-brand-600 disabled:bg-brand-700 text-white font-medium rounded-lg text-sm shadow-lg shadow-brand-500/20 transition-all flex items-center gap-2 cursor-pointer font-semibold"
                  >
                    {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                    <span>{submitting ? 'Logging...' : 'Confirm & Log'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Edit Journey Modal */}
      {isJourneyModalOpen && (
        <div className="fixed inset-0 bg-black/75 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fadeIn">
          <div className="glass border border-gray-800 rounded-2xl w-full max-w-lg p-6 relative overflow-hidden shadow-2xl">
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-brand-500 to-indigo-500"></div>

            <div className="flex justify-between items-center mb-5">
              <h2 className="text-xl font-bold text-white">Edit Trip Details</h2>
              <button
                onClick={() => setIsJourneyModalOpen(false)}
                className="text-gray-400 hover:text-white transition-colors cursor-pointer"
              >
                ✕
              </button>
            </div>

            {editJourneyError && (
              <div className="bg-red-500/10 border border-red-500/30 text-red-400 p-3 rounded-lg text-sm mb-4 flex items-start gap-2 animate-shake">
                <AlertCircle size={16} className="shrink-0 mt-0.5" />
                <span>{editJourneyError}</span>
              </div>
            )}

            <form onSubmit={handleEditJourneySubmit} className="space-y-4">
              <div>
                <label className="block text-gray-400 text-xs font-semibold uppercase mb-1">Trip Title</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Europe Odyssey"
                  value={journeyEditForm.title}
                  onChange={(e) => setJourneyEditForm({ ...journeyEditForm, title: e.target.value })}
                  className="w-full bg-gray-950/60 border border-gray-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-brand-500 text-sm placeholder:text-gray-600 transition-colors"
                />
              </div>

              <div>
                <label className="block text-gray-400 text-xs font-semibold uppercase mb-1">Destinations (comma separated)</label>
                <input
                  type="text"
                  placeholder="e.g. Paris, Rome, Amsterdam"
                  value={journeyEditForm.destinations}
                  onChange={(e) => setJourneyEditForm({ ...journeyEditForm, destinations: e.target.value })}
                  className="w-full bg-gray-950/60 border border-gray-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-brand-500 text-sm placeholder:text-gray-600 transition-colors"
                />
              </div>

              <div>
                <label className="block text-gray-400 text-xs font-semibold uppercase mb-1">Total Budget (INR)</label>
                <input
                  type="number"
                  step="0.01"
                  required
                  min="1"
                  placeholder="0.00"
                  value={journeyEditForm.total_budget}
                  onChange={(e) => setJourneyEditForm({ ...journeyEditForm, total_budget: e.target.value })}
                  className="w-full bg-gray-950/60 border border-gray-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-brand-500 text-sm placeholder:text-gray-600 transition-colors"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-gray-400 text-xs font-semibold uppercase mb-1">Start Date</label>
                  <input
                    type="date"
                    required
                    value={journeyEditForm.start_date}
                    onChange={(e) => setJourneyEditForm({ ...journeyEditForm, start_date: e.target.value })}
                    className="w-full bg-gray-950/60 border border-gray-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-brand-500 text-sm transition-colors"
                  />
                </div>
                <div>
                  <label className="block text-gray-400 text-xs font-semibold uppercase mb-1">End Date</label>
                  <input
                    type="date"
                    required
                    value={journeyEditForm.end_date}
                    onChange={(e) => setJourneyEditForm({ ...journeyEditForm, end_date: e.target.value })}
                    className="w-full bg-gray-950/60 border border-gray-800 rounded-lg p-2.5 text-white focus:outline-none focus:border-brand-500 text-sm transition-colors"
                  />
                </div>
              </div>

              <div className="flex gap-3 justify-end pt-4 border-t border-gray-800/60 mt-6">
                <button
                  type="button"
                  onClick={() => setIsJourneyModalOpen(false)}
                  className="px-4 py-2 border border-gray-850 hover:bg-gray-800 hover:border-gray-700 text-gray-400 font-medium rounded-lg text-sm transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editJourneySubmitting}
                  className="px-4 py-2 bg-brand-500 hover:bg-brand-600 disabled:bg-brand-700 text-white font-medium rounded-lg text-sm shadow-lg shadow-brand-500/20 transition-all flex items-center gap-2 cursor-pointer font-semibold"
                >
                  {editJourneySubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>{editJourneySubmitting ? 'Saving...' : 'Save Changes'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Floating AI Scam Consultant Chat Button */}
      <button
        onClick={() => setIsChatOpen(!isChatOpen)}
        className="fixed bottom-6 right-6 p-4 bg-brand-500 hover:bg-brand-600 text-white rounded-full shadow-2xl shadow-brand-500/30 hover:shadow-brand-500/50 hover:scale-105 active:scale-95 transition-all z-[9999] cursor-pointer flex items-center justify-center border border-brand-400/25"
        title="Consult AI Scam Assistant"
      >
        <MessageSquare size={24} />
      </button>

      {/* Floating Glassmorphic AI Chat Panel */}
      {isChatOpen && (
        <div className="fixed bottom-24 right-6 w-full max-w-[380px] h-[500px] glass border border-gray-850 rounded-2xl shadow-2xl z-[9999] overflow-hidden flex flex-col animate-slideUp">
          {/* Header */}
          <div className="p-4 bg-gradient-to-r from-brand-500/20 to-indigo-500/20 border-b border-gray-800/80 flex justify-between items-center relative">
            <div className="absolute inset-0 bg-brand-500/5 blur-sm pointer-events-none"></div>
            <div className="flex items-center gap-2 relative z-10">
              <Sparkles className="w-4 h-4 text-brand-400 animate-pulse" />
              <h3 className="font-bold text-white text-sm">AI Scam Consultant</h3>
            </div>
            <button
              onClick={() => setIsChatOpen(false)}
              className="text-gray-400 hover:text-white transition-colors cursor-pointer text-xs font-semibold"
            >
              ✕
            </button>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-thin scrollbar-thumb-gray-800">
            {chatMessages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-xs leading-relaxed shadow-sm ${
                    msg.role === 'user'
                      ? 'bg-brand-500 text-white rounded-br-none'
                      : 'bg-gray-900/90 text-gray-200 border border-gray-800/50 rounded-bl-none'
                  }`}
                >
                  {msg.content}
                </div>
              </div>
            ))}
            {chatSending && (
              <div className="flex justify-start">
                <div className="bg-gray-900/90 border border-gray-800/50 rounded-2xl rounded-bl-none px-4 py-3 shadow-sm flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 text-brand-400 animate-spin" />
                  <span className="text-gray-400 text-2xs font-semibold uppercase tracking-wider animate-pulse">Analyzing...</span>
                </div>
              </div>
            )}
            {chatError && (
              <div className="text-center text-red-400 text-2xs bg-red-500/10 border border-red-500/25 p-2 rounded-lg leading-tight">
                {chatError}
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Input Form */}
          <form onSubmit={handleSendChatMessage} className="p-3 border-t border-gray-850 bg-gray-950/40 flex gap-2">
            <input
              type="text"
              placeholder="Am I being charged too much for..."
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              disabled={chatSending}
              className="flex-1 bg-gray-950/80 border border-gray-800 rounded-xl px-3 py-2 text-white placeholder:text-gray-600 focus:outline-none focus:border-brand-500 text-xs transition-colors"
            />
            <button
              type="submit"
              disabled={chatSending || !chatInput.trim()}
              className="p-2 bg-brand-500 hover:bg-brand-600 disabled:bg-brand-700 text-white rounded-xl shadow cursor-pointer transition-colors flex items-center justify-center shrink-0"
            >
              <Send size={14} />
            </button>
          </form>
        </div>
      )}
    </div>
  )
}

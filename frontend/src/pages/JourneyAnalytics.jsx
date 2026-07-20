import React, { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { ArrowLeft, Loader2, AlertCircle, TrendingUp, Calendar } from 'lucide-react'
import { ResponsiveContainer, PieChart, Pie, Cell, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend } from 'recharts'
import { useAuth } from '../context/AuthContext.jsx'
import api from '../utils/api.js'

export default function JourneyAnalytics() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()

  const [journey, setJourney] = useState(null)
  const [expenses, setExpenses] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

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
    } catch (err) {
      console.error('Error fetching analytics data:', err)
      setError(err.message || 'Failed to load trip analytics.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchData()
  }, [id])

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b0f19] flex items-center justify-center text-white">
        <div className="text-center">
          <Loader2 className="w-8 h-8 border-4 border-brand-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-gray-400 text-sm">Analyzing expense logs...</p>
        </div>
      </div>
    )
  }

  if (error || !journey) {
    return (
      <div className="min-h-screen bg-[#0b0f19] flex items-center justify-center text-white p-6">
        <div className="glass border-red-500/20 rounded-xl p-8 text-center max-w-md mx-auto">
          <AlertCircle className="w-12 h-12 text-red-400 mx-auto mb-4" />
          <h3 className="text-lg font-bold text-white mb-2">Error Loading Analytics</h3>
          <p className="text-gray-400 text-sm mb-6">{error || 'Trip details not found.'}</p>
          <button
            onClick={() => navigate(`/journeys/${id}`)}
            className="px-4 py-2 bg-gray-800 hover:bg-gray-700 text-white rounded-lg font-medium text-sm transition-all"
          >
            Go Back
          </button>
        </div>
      </div>
    )
  }

  // Calculate statistics
  const totalSpent = expenses.reduce((sum, exp) => sum + exp.amount_home, 0)
  const progressPct = Math.min((totalSpent / journey.total_budget) * 100, 100)
  const remainingBudget = journey.total_budget - totalSpent

  // Category Colors
  const CHART_COLORS = {
    Food: '#f97316',
    Stay: '#3b82f6',
    Transport: '#06b6d4',
    Shopping: '#a855f7',
    Activities: '#10b981',
    Misc: '#6b7280'
  }

  // Group expenses by category
  const categoryData = (() => {
    const totals = {}
    expenses.forEach((exp) => {
      const cat = exp.category || 'Misc'
      totals[cat] = (totals[cat] || 0) + exp.amount_home
    })
    return Object.keys(totals).map((cat) => ({
      name: cat,
      value: Math.round(totals[cat] * 100) / 100
    }))
  })()

  // Group expenses chronologically for pacing
  const dateData = (() => {
    const sortedExpenses = [...expenses].sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
    const cumulativeData = []
    let cumulativeSum = 0
    const datesSeen = {}
    
    sortedExpenses.forEach((exp) => {
      const dateStr = new Date(exp.created_at).toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric'
      })
      
      cumulativeSum += exp.amount_home
      
      if (datesSeen[dateStr] !== undefined) {
        cumulativeData[datesSeen[dateStr]].total = Math.round(cumulativeSum * 100) / 100
      } else {
        datesSeen[dateStr] = cumulativeData.length
        cumulativeData.push({
          date: dateStr,
          total: Math.round(cumulativeSum * 100) / 100
        })
      }
    })
    return cumulativeData
  })()

  const formattedStartDate = journey.start_date
    ? new Date(journey.start_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : ''
  const formattedEndDate = journey.end_date
    ? new Date(journey.end_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })
    : ''

  return (
    <div className="min-h-screen bg-[#0b0f19] text-[#f3f4f6] p-6 lg:p-10 relative overflow-hidden">
      {/* Background glow decoration */}
      <div className="absolute top-[-20%] left-[-20%] w-[50%] h-[50%] bg-[#5275ff]/5 rounded-full blur-[120px] pointer-events-none"></div>

      <div className="max-w-6xl mx-auto z-10 relative">
        
        {/* Header section */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-8">
          <div>
            <button
              onClick={() => navigate(`/journeys/${id}`)}
              className="flex items-center gap-2 text-sm text-gray-400 hover:text-white transition-colors mb-4 group cursor-pointer"
            >
              <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
              <span>Back to journey details</span>
            </button>
            <h1 className="text-3xl font-extrabold text-white flex items-center gap-3">
              <TrendingUp size={30} className="text-brand-400" />
              <span>{journey.destination} Analytics</span>
            </h1>
            <p className="text-gray-400 text-sm mt-1 flex items-center gap-2">
              <Calendar size={14} />
              <span>{formattedStartDate} — {formattedEndDate}</span>
            </p>
          </div>
        </div>

        {/* Stats breakdown grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          <div className="glass rounded-xl p-5 border border-gray-850">
            <p className="text-gray-500 text-2xs uppercase font-semibold">Total Budget</p>
            <p className="text-2xl font-bold text-white mt-1">INR {journey.total_budget.toLocaleString()}</p>
          </div>

          <div className="glass rounded-xl p-5 border border-gray-850">
            <p className="text-gray-500 text-2xs uppercase font-semibold">Total Spent</p>
            <p className="text-2xl font-bold text-white mt-1">INR {totalSpent.toLocaleString()}</p>
          </div>

          <div className="glass rounded-xl p-5 border border-gray-850">
            <p className="text-gray-500 text-2xs uppercase font-semibold">Remaining Budget</p>
            <p className={`text-2xl font-bold mt-1 ${remainingBudget >= 0 ? 'text-green-400' : 'text-red-400'}`}>
              INR {remainingBudget.toLocaleString()}
            </p>
          </div>

          <div className="glass rounded-xl p-5 border border-gray-850">
            <p className="text-gray-500 text-2xs uppercase font-semibold">Budget Burn Rate</p>
            <div className="flex items-center gap-3 mt-1.5">
              <div className="flex-1 h-2 bg-gray-800 rounded-full overflow-hidden">
                <div 
                  className={`h-full rounded-full ${progressPct >= 90 ? 'bg-red-500' : 'bg-brand-500'}`}
                  style={{ width: `${progressPct}%` }}
                ></div>
              </div>
              <span className="text-sm font-bold text-white">{progressPct.toFixed(0)}%</span>
            </div>
          </div>
        </div>

        {/* Analytics charts panels */}
        {expenses.length === 0 ? (
          <div className="glass rounded-2xl p-12 text-center border border-gray-850">
            <TrendingUp size={48} className="text-gray-600 mx-auto mb-4" />
            <h3 className="text-lg font-bold text-white mb-2">No Data Available</h3>
            <p className="text-gray-400 text-sm max-w-sm mx-auto">
              Please log one or more expenses on your trip page to build category allocation and trajectory dashboards.
            </p>
            <button
              onClick={() => navigate(`/journeys/${id}`)}
              className="mt-6 px-5 py-2.5 bg-brand-500 hover:bg-brand-600 text-white rounded-lg text-sm font-semibold transition-colors shadow-lg cursor-pointer"
            >
              Log Expenses
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            
            {/* Pie Chart: Category Allocation */}
            <div className="glass rounded-2xl p-6 border border-gray-850 flex flex-col justify-between min-h-[400px]">
              <h3 className="text-lg font-semibold text-white mb-4">Category Allocation (INR)</h3>
              <div className="flex-1 min-h-0 relative flex items-center justify-center">
                <ResponsiveContainer width="100%" height={280}>
                  <PieChart>
                    <Pie
                      data={categoryData}
                      cx="50%"
                      cy="48%"
                      innerRadius={65}
                      outerRadius={95}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {categoryData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={CHART_COLORS[entry.name] || CHART_COLORS.Misc} />
                      ))}
                    </Pie>
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', borderRadius: '8px' }}
                      itemStyle={{ color: '#fff' }}
                      formatter={(value) => [`INR ${value.toLocaleString()}`, 'Total Spent']}
                    />
                    <Legend 
                      iconType="circle" 
                      layout="horizontal" 
                      verticalAlign="bottom" 
                      align="center"
                      wrapperStyle={{ fontSize: '12px', color: '#9ca3af', paddingTop: '15px' }} 
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Line Chart: Pacing Trajectory */}
            <div className="glass rounded-2xl p-6 border border-gray-850 flex flex-col justify-between min-h-[400px]">
              <h3 className="text-lg font-semibold text-white mb-4">Spending Trajectory (INR Cumulative)</h3>
              <div className="flex-1 min-h-0 flex items-center justify-center">
                <ResponsiveContainer width="100%" height={280}>
                  <LineChart data={dateData} margin={{ top: 10, right: 15, left: -10, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" vertical={false} />
                    <XAxis dataKey="date" stroke="#9ca3af" fontSize={11} tickLine={false} />
                    <YAxis stroke="#9ca3af" fontSize={11} tickLine={false} />
                    <Tooltip
                      contentStyle={{ backgroundColor: '#0f172a', borderColor: '#1e293b', borderRadius: '8px' }}
                      itemStyle={{ color: '#fff' }}
                      formatter={(value) => [`INR ${value.toLocaleString()}`, 'Cumulative']}
                    />
                    <Line
                      type="monotone"
                      dataKey="total"
                      stroke="#5275ff"
                      strokeWidth={3}
                      dot={{ fill: '#5275ff', strokeWidth: 2, r: 4 }}
                      activeDot={{ r: 6 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

          </div>
        )}

      </div>
    </div>
  )
}

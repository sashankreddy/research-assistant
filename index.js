
require('dotenv').config()
const express = require('express')
const mongoose = require('mongoose')

const Groq = require('groq-sdk')
const axios = require('axios')

const groq = new Groq({ apiKey: process.env.GROQ_API_KEY })

const app = express()
app.use(express.json())


async function searchWeb(topic) {
  const response = await axios.post('https://google.serper.dev/search', 
    { q: topic, num: 5 },
    { headers: { 'X-API-KEY': process.env.SERPER_API_KEY } }
  )
  
  return response.data.organic.map(result => ({
    title: result.title,
    url: result.link,
    snippet: result.snippet
  }))
}

async function summarizeWithAI(topic, sources) {
  const sourcesText = sources.map((s, i) => 
    `${i + 1}. ${s.title}\n${s.snippet}`
  ).join('\n\n')

  const completion = await groq.chat.completions.create({
    model: 'llama-3.3-70b-versatile',
    messages: [
      {
        role: 'user',
        content: `Research topic: ${topic}\n\nSources:\n${sourcesText}\n\nPlease provide a clear, concise summary of this topic based on the sources above.`
      }
    ]
  })

  return completion.choices[0].message.content
}

mongoose.connect(process.env.MONGODB_URI)
  .then(() => console.log('Connected to MongoDB!'))
  .catch((err) => console.log('Connection failed:', err))


const researchSchema = new mongoose.Schema({
  topic: { type: String, required: true },
  summary: { type: String, required: true },
  sources: [{ title: String, url: String, snippet: String }],
  createdAt: { type: Date, default: Date.now }
})


const Research = mongoose.model('Research', researchSchema)


app.post('/research', async (req, res) => {
  try {
    const { topic } = req.body

    if (!topic) {
      return res.status(400).json({ message: 'Topic is required' })
    }

    // Step 1: Search the web
    const sources = await searchWeb(topic)

    // Step 2: Summarize with AI
    const summary = await summarizeWithAI(topic, sources)

    // Step 3: Save to database
    const research = new Research({ topic, summary, sources })
    await research.save()

    // Step 4: Return result
    res.status(201).json({ topic, summary, sources })

  } catch (err) {
    res.status(500).json({ message: 'Something went wrong', error: err.message })
  }
})

// GET all research
app.get('/research', async (req, res) => {
  try {
    const allResearch = await Research.find().sort({ createdAt: -1 })
    res.json(allResearch)
  } catch (err) {
    res.status(500).json({ message: 'Something went wrong' })
  }
})

// GET one research
app.get('/research/:id', async (req, res) => {
  try {
    const research = await Research.findById(req.params.id)
    if (!research) return res.status(404).json({ message: 'Not found' })
    res.json(research)
  } catch (err) {
    res.status(400).json({ message: 'Invalid ID' })
  }
})

// DELETE research
app.delete('/research/:id', async (req, res) => {
  try {
    const research = await Research.findByIdAndDelete(req.params.id)
    if (!research) return res.status(404).json({ message: 'Not found' })
    res.json({ message: 'Deleted successfully' })
  } catch (err) {
    res.status(400).json({ message: 'Invalid ID' })
  }
})

app.listen(3000, () => {
  console.log('Server running on port 3000')
})

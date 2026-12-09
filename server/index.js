import app from './app.js'

const PORT = Number(process.env.PORT || 3001)

app.listen(PORT, () => {
  console.log(`Backend IoT escuchando en http://localhost:${PORT}`)
})

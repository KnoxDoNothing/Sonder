import { Route, Routes } from 'react-router-dom'
import { Home, Scenes, Styles, Plan, Gallery } from './pages'
import Shoot from './Shoot'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/scenes" element={<Scenes />} />
      <Route path="/styles" element={<Styles />} />
      <Route path="/plan" element={<Plan />} />
      <Route path="/shoot" element={<Shoot />} />
      <Route path="/gallery" element={<Gallery />} />
      <Route path="*" element={<Home />} />
    </Routes>
  )
}

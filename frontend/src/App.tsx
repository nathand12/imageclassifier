import { useState,useEffect } from 'react'
import './App.css'
import type { Bird } from './types';
import {northernCardinal } from './sampleBird'
import { SongCard } from './components/bird-page/SongCard';


function App() {
  const [count, setCount] = useState(0)
  const [currentId, setCurrentId] = useState<String>("Northern Cardinal")
  const [bird, setBird] = useState<Bird>(northernCardinal)

  return (
    <>
    <div>
      <SongCard currentId={currentId}></SongCard>
    </div>
    </>
  )
}

export default App

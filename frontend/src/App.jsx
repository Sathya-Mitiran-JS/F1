import RecordBook from './pages/RecordBook.jsx';
import { BrowserRouter, Routes, Route, Navigate, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { getCurrentYear } from './lib/api.js';
import Layout from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import Standings from './pages/Standings.jsx';
import Season from './pages/Season.jsx';
import Calendar from './pages/Calendar.jsx';
import DriversPage from './pages/DriversPage.jsx';
import DriverProfile from './pages/DriverProfile.jsx';
import TeamsPage from './pages/TeamsPage.jsx';
import TeamProfile from './pages/TeamProfile.jsx';
import RaceResult from './pages/RaceResult.jsx';
import CrazyStats from './pages/CrazyStats.jsx';
import EntryForm from './pages/EntryForm.jsx';
import AllTimeRecords from './pages/AllTimeRecords.jsx';
import Rankings from './pages/Rankings.jsx';
import TeammateBattles from './pages/TeammateBattles.jsx';
import RaceWeekendHub from './pages/RaceWeekendHub.jsx';
import StatsHub from './pages/StatsHub.jsx';
import Awards from './pages/Awards.jsx';
import HallOfFame from './pages/HallOfFame.jsx';
import News from './pages/News.jsx';
import Museum from './pages/Museum.jsx';
import Paddock from './pages/Paddock.jsx';
import Elimination from './pages/Elimination.jsx';
import Inbox from './pages/Inbox.jsx';
import Universe from './pages/Universe.jsx';
function CurrentSeasonRedirect() {
  const navigate = useNavigate();
  useEffect(() => {
    getCurrentYear().then(y => navigate(`/season/${y}`, {
      replace: true
    }));
  }, []);
  return null;
}
export default function App() {
  return <BrowserRouter>
      <Routes>
        <Route path="/" element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="standings" element={<Standings />} />
          <Route path="season/:year" element={<Season />} />
          <Route path="calendar" element={<Calendar />} />
          <Route path="drivers" element={<DriversPage />} />
          <Route path="driver/:id" element={<DriverProfile />} />
          <Route path="teams" element={<TeamsPage />} />
          <Route path="team/:id" element={<TeamProfile />} />
          <Route path="race/:id" element={<RaceResult />} />
          <Route path="crazy-stats" element={<RecordBook initialCategory="Races" />} />
          <Route path="entry" element={<EntryForm />} />
          <Route path="records" element={<RecordBook />} />
          <Route path="rankings" element={<RecordBook />} />
          <Route path="teammates" element={<TeammateBattles />} />
          <Route path="weekend/:id" element={<RaceWeekendHub />} />
          <Route path="stats" element={<StatsHub />} />
          <Route path="awards" element={<Awards />} />
          <Route path="hall-of-fame" element={<HallOfFame />} />
          <Route path="news" element={<News />} />
          <Route path="museum" element={<Museum />} />
          <Route path="paddock" element={<Paddock />} />
          <Route path="elimination" element={<Elimination />} />
          <Route path="inbox" element={<Inbox />} />
          <Route path="universe" element={<Universe />} />
          {}
          <Route path="season" element={<CurrentSeasonRedirect />} />
          <Route path="advance" element={<CurrentSeasonRedirect />} />
        </Route>
      </Routes>
    </BrowserRouter>;
}

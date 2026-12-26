import React, { useState } from 'react';

import Navbar from './components/Navbar';
import HeroSection from './components/HeroSection';
import MenuSection from './components/MenuSection';
import ReviewsSection from './components/ReviewsSection';
import Footer from './components/Footer';
import ReservationModal from './components/ReservationModal';
import MobileStickyBar from './components/MobileStickyBar';
import CookieBanner from './components/CookieBanner';

import { trackConversion } from './utils/analytics';
import { fbqTrack, fbqTrackCustom } from './lib/fbpixel';
import { withVisitorSource } from './utils/visitorLinks';

const ORDER_URL = 'https://pedidos.thaithaimerida.com/';
const WA_URL = 'https://wa.me/529999317457?text=Hola%2C%20quiero%20hacer%20un%20pedido!';

export default function App() {
  const [reserveOpen, setReserveOpen] = useState(false);
  // Preserve the entry source without tracking storage.
  const [visitorLinks] = useState(() => ({
    order: withVisitorSource(ORDER_URL, window.location.search),
    home: withVisitorSource('/', window.location.search),
  }));

  const handleOrder = (source) => {
    trackConversion('click_pedir_online', { source, value: 5 });
    fbqTrackCustom('click_pedir_online', { source, content_category: 'delivery' });
  };

  const handleWhatsApp = (source) => {
    trackConversion('click_whatsapp', { source, value: 3 });
    fbqTrack('Lead', { content_category: 'whatsapp_contact' });
    window.open(WA_URL, '_blank', 'noopener,noreferrer');
  };

  const openReserve = () => {
    trackConversion('click_reservar', { value: 10 });
    fbqTrackCustom('click_reservar', { content_category: 'table_reservation' });
    setReserveOpen(true);
  };

  return (
    <div className="min-h-screen bg-zinc-950 text-slate-200 font-sans overflow-x-hidden pb-20 md:pb-0">
      <Navbar
        orderHref={visitorLinks.order}
        homeHref={visitorLinks.home}
        onReserve={openReserve}
        onOrder={handleOrder}
        onWhatsApp={handleWhatsApp}
      />

      <main>
        <div className="landing-intro">
          <HeroSection orderHref={visitorLinks.order} onOrder={handleOrder} onReserve={openReserve} />
          <CookieBanner />
        </div>
        <MenuSection orderHref={visitorLinks.order} onOrder={handleOrder} />
        <ReviewsSection />
      </main>

      <Footer orderHref={visitorLinks.order} onWhatsApp={handleWhatsApp} onOrder={handleOrder} onReserve={openReserve} />

      <MobileStickyBar orderHref={visitorLinks.order} onReserve={openReserve} onOrder={handleOrder} />

      <ReservationModal isOpen={reserveOpen} onClose={() => setReserveOpen(false)} />
    </div>
  );
}

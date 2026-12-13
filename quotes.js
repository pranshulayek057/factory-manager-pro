// Short motivational lines for factory owners (original text), English + Hindi, with emoji.
export const QUOTES = [
  ['🧵', 'Every stitch counts — and so does every rupee.', 'हर टांका मायने रखता है — और हर रुपया भी।'],
  ['🌅', 'A clear book in the morning means a calm mind at night.', 'सुबह साफ़ हिसाब, रात को सुकून की नींद।'],
  ['💪', 'Your workers build the product. You build the trust.', 'कारीगर माल बनाते हैं, आप भरोसा बनाते हैं।'],
  ['📈', 'Small daily records grow into big business decisions.', 'रोज़ के छोटे हिसाब से बड़े फ़ैसले बनते हैं।'],
  ['🤝', 'Pay on time, and good workers stay for life.', 'समय पर भुगतान करें, अच्छे कारीगर हमेशा साथ रहेंगे।'],
  ['🎯', 'What gets counted gets improved.', 'जो गिना जाता है, वही सुधरता है।'],
  ['☀️', 'Start the day with attendance, end it with a smile.', 'दिन की शुरुआत हाज़िरी से, अंत मुस्कान से।'],
  ['🪡', 'Quality is a habit, not a one-day effort.', 'गुणवत्ता एक आदत है, एक दिन का काम नहीं।'],
  ['💡', 'Know your numbers and you will never fear the month-end.', 'अपने आँकड़े जानिए, महीने के अंत से डर नहीं लगेगा।'],
  ['🏭', 'A small factory with clean accounts beats a big one in chaos.', 'साफ़ हिसाब वाली छोटी फैक्ट्री, गड़बड़ वाली बड़ी से बेहतर।'],
  ['🌱', 'Every big brand began as a small workshop.', 'हर बड़ा ब्रांड एक छोटी वर्कशॉप से शुरू हुआ था।'],
  ['⏱️', 'Five minutes of record-keeping saves five hours of confusion.', 'पाँच मिनट का हिसाब, पाँच घंटे की उलझन बचाता है।'],
  ['🙏', 'Respect for workers is the strongest thread in any business.', 'कारीगरों का सम्मान हर कारोबार का सबसे मज़बूत धागा है।'],
  ['💰', 'Watch the small expenses — they add up quietly.', 'छोटे खर्चों पर नज़र रखें — ये चुपचाप बढ़ते हैं।'],
  ['🚀', 'Consistency turns a workshop into a company.', 'लगातार मेहनत वर्कशॉप को कंपनी बना देती है।'],
  ['🧾', 'A receipt today avoids an argument tomorrow.', 'आज की रसीद, कल की बहस से बचाती है।'],
  ['🌟', 'Good work deserves fair pay — and fair records.', 'अच्छे काम का हक़ है सही मज़दूरी और सही हिसाब।'],
  ['📅', 'Plan the week, check the day, celebrate the month.', 'हफ़्ते की योजना, दिन की जाँच, महीने का जश्न।'],
  ['🔒', 'Your data is your factory’s memory — back it up.', 'आपका डेटा फैक्ट्री की याददाश्त है — बैकअप रखें।'],
  ['🎉', 'Celebrate the best worker of the month — it costs little and means a lot.', 'महीने के सबसे अच्छे कारीगर को सराहें — कम खर्च, बड़ा असर।'],
  ['🧠', 'Decisions based on data beat decisions based on guesses.', 'अंदाज़े से नहीं, आँकड़ों से फ़ैसले लें।'],
  ['🛠️', 'Fix small problems before they become big repairs.', 'छोटी दिक़्क़त को बड़ी होने से पहले सुलझाएँ।'],
  ['🌈', 'Busy hands, honest books, happy home.', 'व्यस्त हाथ, ईमानदार हिसाब, खुशहाल घर।'],
  ['⚡', 'Do today’s entries today — tomorrow has its own work.', 'आज की एंट्री आज करें — कल का अपना काम है।'],
  ['🏆', 'Profit is the reward for paying attention.', 'मुनाफ़ा ध्यान देने का इनाम है।'],
  ['🌻', 'Grow steady, not just fast.', 'तेज़ ही नहीं, मज़बूती से बढ़ें।'],
  ['📦', 'Every order delivered on time is free advertising.', 'समय पर दिया हर ऑर्डर मुफ़्त का विज्ञापन है।'],
  ['🫶', 'A thank-you to your team is the cheapest bonus.', 'टीम को धन्यवाद सबसे सस्ता बोनस है।'],
  ['🔍', 'Check the cash box daily; peace of mind follows.', 'रोज़ नकद गिनें, मन की शांति अपने आप आएगी।'],
  ['✨', 'Today is a good day to grow your business.', 'आज अपना कारोबार बढ़ाने का अच्छा दिन है।'],
];
let last = -1;
export function randomQuote(lang = 'en') {
  let i = Math.floor(Math.random() * QUOTES.length);
  if (i === last) i = (i + 1) % QUOTES.length;
  last = i;
  const [emoji, en, hi] = QUOTES[i];
  return { emoji, text: lang === 'hi' ? hi : en };
}

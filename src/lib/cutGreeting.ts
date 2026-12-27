export type CutGreetingMood = 'coffee' | 'happy';
export type CutGreetingPeriod = 'morning' | 'afternoon' | 'evening';

export interface CutGreeting {
    period: CutGreetingPeriod;
    headline: string;
    body: string;
    cta: string;
    mood: CutGreetingMood;
}

export function getCutTimeGreeting(date: Date = new Date()): CutGreeting {
    const hour = date.getHours();

    if (hour >= 5 && hour < 12) {
        return {
            period: 'morning',
            headline: 'Good morning!',
            body: "I'm Cut — ask me anything, I'm here to help you.",
            cta: 'Chat with Cut',
            mood: 'coffee',
        };
    }

    if (hour >= 12 && hour < 18) {
        return {
            period: 'afternoon',
            headline: 'Good afternoon!',
            body: "I'm Cut — ask me anything, I'm here to help you.",
            cta: 'Chat with Cut',
            mood: 'happy',
        };
    }

    return {
        period: 'evening',
        headline: 'Good evening!',
        body: "I'm Cut — ask me anything, I'm here to help you.",
        cta: 'Chat with Cut',
        mood: 'happy',
    };
}

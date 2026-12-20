import { redirect } from 'next/navigation'

// The 3-word demo lives on the landing page (section id="demo").
// This route exists so shared /demo links land on it instead of 404.
export default function DemoPage() {
    redirect('/#demo')
}

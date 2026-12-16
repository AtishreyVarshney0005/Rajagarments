import { useState } from "react";
import "./HomeFaq.css";

const questions = [
  {
    question: "How does the fit run?",
    answer: "Fit varies by style. Check the product page for available sizes and any fit details before ordering.",
  },
  {
    question: "Will you restock a colour?",
    answer: "Availability can change. Check the product page for current stock; a future restock is not guaranteed.",
  },
  {
    question: "How should I wash it?",
    answer: "Care instructions vary by garment. Please follow the care instructions listed on that product's page.",
  },
  {
    question: "Where do you ship?",
    answer: "Delivery availability and estimated arrival dates are confirmed at checkout for your location.",
  },
  {
    question: "Can I return it?",
    answer: "Return and exchange eligibility can vary by style. Check the product page and contact Raja Garments before sending an item back; keep it unused with its original tags attached.",
  },
];

export default function HomeFaq() {
  const [openQuestion, setOpenQuestion] = useState(null);

  return (
    <section className="faq" id="faq" aria-label="Questions">
      <div className="faq__head">
        <p className="eyebrow">QUESTIONS</p>
        <h2 className="h2">Before you <em className="accent">buy</em>.</h2>
      </div>
      <ul className="faq__list">
        {questions.map(({ question, answer }, index) => {
          const isOpen = openQuestion === index;
          const answerId = `faq-${index}`;
          const questionId = `faq-question-${index}`;

          return (
            <li className={`faq__item${isOpen ? " is-open" : ""}`} key={question}>
              <button
                id={questionId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={answerId}
                onClick={() => setOpenQuestion(isOpen ? null : index)}
              >
                <span className="faq__n">{String(index + 1).padStart(2, "0")}</span>
                <span className="faq__q">{question}</span>
                <span className="faq__icon" aria-hidden="true" />
              </button>
              <div
                className="faq__a"
                id={answerId}
                role="region"
                aria-labelledby={questionId}
                aria-hidden={!isOpen}
              >
                <div><p>{answer}</p></div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

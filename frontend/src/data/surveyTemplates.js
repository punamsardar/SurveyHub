export const surveyTemplates = [
  {
    id: 'customer-satisfaction',
    name: 'Customer Satisfaction',
    category: 'Customer Experience',
    description: 'Understand satisfaction, service quality, and customer loyalty.',
    questions: [
      { questionText: 'How satisfied are you with your recent experience?', type: 'single-choice', options: ['Very dissatisfied', 'Dissatisfied', 'Neutral', 'Satisfied', 'Very satisfied'], required: true },
      { questionText: 'What did you contact us about?', type: 'single-choice', options: ['Product', 'Billing', 'Technical support', 'Other'], required: true },
      { questionText: 'Was your issue resolved?', type: 'single-choice', options: ['Yes', 'No'], required: true },
      { questionText: 'What could we improve?', type: 'short-text', required: false }
    ]
  },
  {
    id: 'employee-feedback',
    name: 'Employee Feedback',
    category: 'People & Culture',
    description: 'Gather thoughtful feedback about the workplace and team experience.',
    questions: [
      { questionText: 'How supported do you feel by your team?', type: 'single-choice', options: ['Not at all supported', 'Slightly supported', 'Moderately supported', 'Very supported', 'Completely supported'], required: true },
      { questionText: 'Which area would you most like to improve?', type: 'single-choice', options: ['Communication', 'Tools', 'Career growth', 'Work-life balance'], required: true },
      { questionText: 'What is working well for you?', type: 'short-text', required: false },
      { questionText: 'Would you recommend this workplace to a colleague?', type: 'single-choice', options: ['Yes', 'No'], required: true }
    ]
  },
  {
    id: 'event-feedback',
    name: 'Event Feedback',
    category: 'Events',
    description: 'Evaluate an event’s content, organization, and overall experience.',
    questions: [
      { questionText: 'Which event did you attend?', type: 'short-text', required: true },
      { questionText: 'How would you rate the event overall?', type: 'single-choice', options: ['Poor', 'Fair', 'Good', 'Very good', 'Excellent'], required: true },
      { questionText: 'Which sessions were most useful?', type: 'short-text', required: false },
      { questionText: 'Would you attend another event like this?', type: 'single-choice', options: ['Yes', 'No'], required: true }
    ]
  },
  {
    id: 'product-research',
    name: 'Product Research',
    category: 'Product & Research',
    description: 'Learn about user needs, feature priorities, and product usability.',
    questions: [
      { questionText: 'How often do you use this product?', type: 'single-choice', options: ['Daily', 'Weekly', 'Monthly', 'Rarely'], required: true },
      { questionText: 'Which feature matters most to you?', type: 'single-choice', options: ['Speed', 'Ease of use', 'Customization', 'Integrations'], required: true },
      { questionText: 'How easy is it to complete your main task?', type: 'single-choice', options: ['Very difficult', 'Difficult', 'Neither easy nor difficult', 'Easy', 'Very easy'], required: true },
      { questionText: 'What would you change?', type: 'short-text', required: false }
    ]
  },
  {
    id: 'website-feedback',
    name: 'Website Feedback',
    category: 'Digital Experience',
    description: 'Find friction in navigation, content, and key website tasks.',
    questions: [
      { questionText: 'What were you trying to accomplish today?', type: 'short-text', required: true },
      { questionText: 'How easy was it to find what you needed?', type: 'single-choice', options: ['Very difficult', 'Difficult', 'Neither easy nor difficult', 'Easy', 'Very easy'], required: true },
      { questionText: 'Did you complete your task?', type: 'single-choice', options: ['Yes', 'No'], required: true },
      { questionText: 'What would make this website easier to use?', type: 'short-text', required: false }
    ]
  },
  {
    id: 'student-feedback',
    name: 'Student Feedback',
    category: 'Education',
    description: 'Collect student feedback on course materials and learning support.',
    questions: [
      { questionText: 'Which course or class is this feedback about?', type: 'short-text', required: true },
      { questionText: 'How clear are the course materials?', type: 'single-choice', options: ['Not at all clear', 'Slightly clear', 'Moderately clear', 'Very clear', 'Extremely clear'], required: true },
      { questionText: 'Which learning resource helped you most?', type: 'single-choice', options: ['Lectures', 'Readings', 'Practice work', 'Study groups'], required: true },
      { questionText: 'What would improve your learning experience?', type: 'short-text', required: false }
    ]
  },
  {
    id: 'market-research',
    name: 'Market Research',
    category: 'Product & Research',
    description: 'Explore customer needs, preferences, and purchase considerations.',
    questions: [
      { questionText: 'Which option best describes your current solution?', type: 'single-choice', options: ['Dedicated product', 'Several tools', 'Manual process', 'No solution'], required: true },
      { questionText: 'Which factor influences your decision most?', type: 'single-choice', options: ['Price', 'Quality', 'Ease of use', 'Support'], required: true },
      { questionText: 'How likely are you to consider a new solution this year?', type: 'single-choice', options: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10'], required: true },
      { questionText: 'What is the most important outcome you need?', type: 'short-text', required: false }
    ]
  }
];

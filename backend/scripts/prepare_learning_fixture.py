"""Prepare synthetic PDF locally, without AI, HTTP, environment edits or database."""
from pathlib import Path
import hashlib
import sys

sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from testing.learning_fixture import learning_pdf_bytes


def main():
    target = Path(__file__).resolve().parents[1]/'.test-artifacts/learning-fixture/studyai-summary-quiz-synthetic.pdf'
    raw = learning_pdf_bytes()
    target.parent.mkdir(parents=True,exist_ok=True)
    if target.exists():
        if target.read_bytes()!=raw:
            raise SystemExit('Existing fixture differs; left untouched.')
    else:
        with target.open('xb') as output:
            output.write(raw)
    print('Synthetic fixture prepared: .test-artifacts/learning-fixture/studyai-summary-quiz-synthetic.pdf')
    print('Pages: 2; numbered facts: 32; real AI calls: 0; database writes: 0')
    print('SHA256:',hashlib.sha256(raw).hexdigest())


if __name__=='__main__':
    main()

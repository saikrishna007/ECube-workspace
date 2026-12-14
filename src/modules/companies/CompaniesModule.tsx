import { Route, Routes } from 'react-router-dom';
import { CompaniesPage } from './CompaniesPage';
import { CompanyFormPage } from './CompanyFormPage';
import { CompanyPage } from './CompanyPage';
import { ReviewContactsPage } from './ReviewContactsPage';

/** Routes under /companies. */
export function CompaniesModule() {
  return (
    <Routes>
      <Route index element={<CompaniesPage />} />
      <Route path="new" element={<CompanyFormPage />} />
      <Route path="review" element={<ReviewContactsPage />} />
      <Route path=":id" element={<CompanyPage />} />
      <Route path=":id/edit" element={<CompanyFormPage />} />
    </Routes>
  );
}
